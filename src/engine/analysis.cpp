#include "../rules/movement.hpp"

using namespace rules;
extern Position current;
extern "C" Move* output();
static int rootCount;
#ifdef __wasm__
extern "C" __attribute__((import_module("env"), import_name("progress"))) void progress(double nodes);
#endif

namespace {
constexpr int maxDepth = 17, extra = 8, maxPly = maxDepth + extra + 4;
constexpr int win = 30000, mateBand = win - maxPly, infinity = 32000;

constexpr int value(char piece) {
    switch (kind(piece)) {
        case 'P': return 100;
        case 'N': return 325;
        case 'B': return 360;
        case 'R': return 525;
        case 'Q': return 925;
        case 'W': return 1025;
        case 'K': return 20000;
        default: return 0;
    }
}

// Symmetric 92-square piece-square tables.
// r = 0..9 from owner's back rank toward opponent's back rank.
// f = 0..4 from outer edge (a/j) toward center files (e/f).
constexpr int knightRankOp[10] = {-18, -6,  4, 12, 18, 22, 18, 10, -4, -16};
constexpr int knightRankEg[10] = {-14, -4,  2,  8, 14, 16, 12,  6, -4, -12};
constexpr int knightFile[5]    = {-24, -8,  4, 12, 16};

constexpr int bishopRankOp[10] = {-10,  2,  6, 10, 11, 10,  7,  4, -2, -8};
constexpr int bishopFile[5]    = { -8,  0,  6, 10, 12};

constexpr int rookRankOp[10]   = { -2, -2,  0,  2,  4,  6, 10, 18, 22, 10};
constexpr int rookRankEg[10]   = { -2,  0,  2,  4,  6,  8, 12, 18, 20, 10};
constexpr int rookFile[5]      = { -6, -2,  3,  6,  9};

constexpr int royalRankOp[10]  = { -6,  2,  6,  8,  8,  6,  2, -2, -6, -10};
constexpr int royalRankEg[10]  = {-10, -2,  4,  8, 12, 12,  8,  4, -2, -8};
constexpr int royalFile[5]     = { -6, -1,  3,  6,  8};

constexpr int kingRankOp[10]   = { 16,  8, -12, -26, -34, -38, -40, -42, -44, -46};
constexpr int kingFileOp[5]    = { -8,  2,  10,  14, -10};
constexpr int kingRankEg[10]   = {-16, -6,   4,  12,  18,  18,  12,   4,  -6, -16};
constexpr int kingFileEg[5]    = {-14, -4,   6,  12,  16};

inline void pieceSquareBonus(char k, int r, int f, int& op, int& eg) {
    switch (k) {
        case 'N':
            op = knightRankOp[r] + knightFile[f];
            eg = knightRankEg[r] + (knightFile[f] * 3) / 4;
            return;
        case 'B':
            op = bishopRankOp[r] + bishopFile[f];
            eg = (bishopRankOp[r] * 3) / 4 + bishopFile[f];
            return;
        case 'R':
            op = rookRankOp[r] + rookFile[f];
            eg = rookRankEg[r] + rookFile[f] / 2;
            return;
        case 'Q':
        case 'W':
            op = royalRankOp[r] + royalFile[f];
            eg = royalRankEg[r] + royalFile[f];
            return;
        case 'K':
            op = kingRankOp[r] + kingFileOp[f];
            eg = kingRankEg[r] + kingFileEg[f];
            return;
        default:
            op = eg = 0;
            return;
    }
}

// Heuristic centipawns, always scored for White. Opening/ending material, PSTs,
// game phase, bishop counts, and pawn cache key update incrementally.
struct Base {
    int opening = 0, ending = 0, phase = 0;
    int nonPawn[2] = {}, bishops[2] = {};
    Key pawns = 0;
    void change(char pc, int i, int delta) {
        if (pc < 'A') return;
        int side = pc >= 'a';
        int sign = side ? -delta : delta;
        char k = kind(pc);
        if (k == 'P') {
            pawns ^= pieces[i][int(pc)];
            opening += sign * 100;
            ending += sign * 105;
            return;
        }
        int x = i % 10, y = i / 10;
        int f = x < 5 ? x : 9 - x;
        int r = side ? y : 9 - y;
        int op = 0, eg = 0;
        pieceSquareBonus(k, r, f, op, eg);
        if (k == 'K') {
            opening += sign * op;
            ending += sign * eg;
            return;
        }
        int mat = value(pc);
        opening += sign * (mat + op);
        ending += sign * (mat + eg);
        nonPawn[side] += delta;
        if (k == 'B') bishops[side] += delta;
        phase += delta * (k == 'Q' || k == 'W' ? 4 : k == 'R' ? 2 : 1);
    }
};
Base totals(const Position& p) {
    Base b;
    for (int i = 0; i < squares; ++i) b.change(p.cells[i], i, 1);
    return b;
}
Base update(Base b, const Position& p, Move m, const Position& child) {
    if (castle(m)) return totals(child);
    b.change(p.cells[from(m)], from(m), -1);
    b.change(p.cells[capturedAt(m)], capturedAt(m), -1);
    b.change(child.cells[to(m)], to(m), 1);
    return b;
}

struct PawnScore { Key key; int opening, ending; unsigned files[2]; signed char passers[2][6]; Byte passerCount[2]; };
PawnScore pawnCache[4096];
inline int promoRowFor(int file, int side) {
    bool outer = file < 2 || file > 7;
    return side ? (outer ? 8 : 9) : (outer ? 1 : 0);
}
inline int chebyshev(int a, int b) {
    int dx = __builtin_abs(a % 10 - b % 10);
    int dy = __builtin_abs(a / 10 - b / 10);
    return dx > dy ? dx : dy;
}
PawnScore structure(const Position& p, Key key) {
    PawnScore& e = pawnCache[key & 4095];
    if (e.key == key) return e;
    e = {key, 0, 0, {0, 0}, {}, {0, 0}};
    unsigned ranks[2][12] = {};
    for (int i = 0; i < squares; ++i) {
        if (kind(p.cells[i]) == 'P') {
            int s = p.cells[i] == 'p';
            int file = i % 10;
            ranks[s][1 + file] |= 1u << (i / 10);
            e.files[s] |= 1u << file;
        }
    }
    for (int s = 0; s < 2; ++s) {
        int sign = s ? -1 : 1;
        for (int f = 1; f <= 10; ++f) {
            unsigned column = ranks[s][f];
            if (!column) continue;
            int file = f - 1;
            int pRow = promoRowFor(file, s);
            unsigned neighbors = ranks[s][f-1] | ranks[s][f+1];
            const auto& other = ranks[1-s];
            unsigned blockers = other[f-1] | other[f] | other[f+1];
            while (column) {
                int row = __builtin_ctz(column);
                int dist = __builtin_abs(pRow - row);
                int advance = 9 - dist;
                unsigned ahead = s ? (2048u - (2u << row)) : (1u << row) - 1;
                bool passed = !((blockers | ranks[s][f]) & ahead);
                bool linked = (neighbors & ((7u << row) >> 1)) != 0;
                int shape = (!neighbors ? -12 : linked ? 10 : 0) - (column & (column-1) ? 14 : 0);
                int bonus = advance * advance;
                e.opening += sign * (shape + bonus / 2 + (passed ? (bonus * 3) / 5 : 0));
                e.ending += sign * (shape + bonus + (passed ? (bonus * 9) / 4 : 0));
                if (passed && e.passerCount[s] < 6) {
                    e.passers[s][e.passerCount[s]++] = static_cast<signed char>(row * 10 + file);
                }
                column &= column - 1;
            }
        }
    }
    return e;
}

// In sparse endings a material lead alone gives no incentive to make
// progress. Reward coordination and limiting the lone king's legal escapes.
// The destination visitor includes escapes via vacant Infinitum squares.
int conversion(const Position& p, int stronger) {
    if (!hasKing(p, 0) || !hasKing(p, 1)) return 0;
    int defender = 1 - stronger;
    const auto& mask = p.occupied[defender];
    if (__builtin_popcountll(mask[0]) + __builtin_popcountll(mask[1]) != 1) return 0;
    int king = p.king[defender], partner = p.king[stronger];
    Position turn = p;
    turn.key ^= state(turn);
    turn.side = defender;
    turn.key ^= state(turn);
    int escapes = 0;
    Byte seen[squares] = {};
    destinations(turn, defender, king, 'K', [&](int b, bool projected, int victim) {
        if (seen[b] || !allowedVictim('K', turn.cells[victim], defender)) return;
        if (legalAfter(play(turn, pack(king, b, 0, projected, victim == b ? -1 : victim)))) {
            seen[b] = 1;
            ++escapes;
        }
    });
    int dx = __builtin_abs(king % 10 - partner % 10);
    int dy = __builtin_abs(king / 10 - partner / 10);
    int edge = __builtin_abs(2 * (king % 10) - 9) + __builtin_abs(2 * (king / 10) - 9);
    return (stronger ? -1 : 1) * (8 * edge - 12 * (dx + dy) - 14 * escapes);
}

struct EvalEntry { Key key; int score; };
EvalEntry evaluations[1 << 16];
int evaluate(const Position& p, const Base& b, int beta) {
    if (!hasKing(p, 0)) return -win;
    if (!hasKing(p, 1)) return win;
    EvalEntry& cached = evaluations[p.key & 65535];
    if (cached.key == p.key) return cached.score;
    int phase = b.phase < 32 ? b.phase : 32;
    PawnScore pawn = structure(p, b.pawns);
    int opScore = b.opening + pawn.opening;
    int egScore = b.ending + pawn.ending;
    // Bishop pair is especially potent on the 92-square board.
    if (b.bishops[0] >= 2) { opScore += 28; egScore += 42; }
    if (b.bishops[1] >= 2) { opScore -= 28; egScore -= 42; }
    // Side-to-move tempo.
    opScore += p.side ? -10 : 10;
    egScore += p.side ? -6 : 6;
    int score = (opScore * phase + egScore * (32 - phase)) / 32;
    if (phase <= 10) {
        int egScale = 10 - phase;
        for (int s = 0; s < 2; ++s) {
            int bestUnstoppable = 0;
            int raceBonus = 0;
            for (int k = 0; k < pawn.passerCount[s]; ++k) {
                int psq = pawn.passers[s][k];
                int file = psq % 10, row = psq / 10;
                int pRow = promoRowFor(file, s);
                int promoSq = pRow * 10 + file;
                int dist = __builtin_abs(pRow - row);
                int ownDist = chebyshev(p.king[s], promoSq);
                int enemyDist = chebyshev(p.king[1 - s], promoSq);
                raceBonus += ((enemyDist * 7 - ownDist * 4) * egScale) / 10;
                if (!b.nonPawn[1 - s]) {
                    int effectiveDist = dist + (p.side != s ? 1 : 0);
                    if (enemyDist > effectiveDist) {
                        int u = 240 + (9 - dist) * 28;
                        if (u > bestUnstoppable) bestUnstoppable = u;
                    }
                }
            }
            score += (s ? -1 : 1) * (raceBonus + bestUnstoppable);
        }
    }
    if (!b.pawns && b.phase <= 8 && __builtin_abs(b.ending) >= 500)
        score += conversion(p, b.ending < 0);

    // Bound dynamic activity so decisive material leads trigger cheap stand-pat cutoffs.
    // Never cache a stand-pat bound as a static evaluation.
    constexpr int maxActivity = 260;
    int materialScore = score;
    int lowerBound = (p.side ? -score : score) - maxActivity;
    if (lowerBound >= beta && lowerBound <= 28000) return p.side ? -lowerBound : lowerBound;

    // Infinitum zone occupancy strategy: reward active pieces using vacant friendly
    // zone origins, penalize self-clogging with pawns, and reward invading enemy zones.
    for (int side = 0; side < 2; ++side) {
        int emptyZone = 0, ownNonPawns = 0, ownPawns = 0, enemyBlockers = 0;
        for (int z : zone[side]) {
            char ch = p.cells[z];
            if (ch == '.') ++emptyZone;
            else if (ours(ch, side)) {
                if (kind(ch) == 'P') ++ownPawns;
                else if (kind(ch) != 'K') ++ownNonPawns;
            } else {
                ++enemyBlockers;
            }
        }
        int zoneTerm = 0;
        if (ownNonPawns > 0 && emptyZone > 0)
            zoneTerm += ownNonPawns * emptyZone * 7;
        if (ownPawns > 0)
            zoneTerm -= ownPawns * 10;
        if (enemyBlockers > 0)
            zoneTerm -= enemyBlockers * (ownNonPawns > 0 ? 12 : 6);
        score += (side ? -1 : 1) * zoneTerm;
    }

    // Mobility is pseudo-legal. Count a projected destination only once,
    // using exactly the same blockers and Wizard immunity as move generation.
    int attacked = 0;
    Byte targets[squares];
    Byte seen[squares] = {}, support[squares] = {}, pressure[squares] = {};
    for (int side = 0; side < 2; ++side) {
        int king = p.king[side], enemy = p.king[1-side];
        int safety = (p.castled & (1 << side) ? 28 : 0);
        for (int d = 0; d < 8; ++d) {
            int j = next[king][d];
            if (j >= 0 && p.cells[j] == color('P', side)) safety += 10;
        }
        int active = 0, danger = 0, attackers = 0, rookFiles = 0;
        for (int w = 0; w < 2; ++w) {
            Key mask = p.occupied[side][w];
            while (mask) {
                int a = 64 * w + __builtin_ctzll(mask);
                mask &= mask - 1;
                char k = kind(p.cells[a]);
                if (k == 'R') {
                    unsigned fbit = 1u << (a % 10);
                    if (!(pawn.files[side] & fbit))
                        rookFiles += !(pawn.files[1 - side] & fbit) ? 20 : 10;
                }
                int weight = k == 'N' ? 4 : k == 'B' ? 3 : k == 'R' ? 2 : 1;
                bool hitsKingRing = false;
                destinations(p, side, a, k, [&](int j, bool projected, int victimAt) {
                    char victim = p.cells[victimAt];
                    if (ours(victim, side)) {
                        if (k != 'K' || kind(victim) != 'W') support[j] = 1;
                        return;
                    }
                    if (!allowedVictim(k, victim, side)) return;
                    if (victim != '.' && kind(victim) != 'K' && !pressure[victimAt]) {
                        pressure[victimAt] = 1;
                        targets[attacked++] = victimAt;
                    }
                    if (seen[j] == a + 1) return;
                    seen[j] = a + 1;
                    if (k != 'K') active += weight;
                    if (projected) active += victim != '.' ? 5 : 1;
                    if (k != 'K' && k != 'P' && (j / 10 - enemy / 10 + 1u) <= 2 &&
                        (j % 10 - enemy % 10 + 1u) <= 2) {
                        hitsKingRing = true;
                        danger += k == 'W' ? 13 : k == 'Q' ? 7 : 3;
                    }
                });
                if (hitsKingRing) ++attackers;
            }
        }
        if (attackers >= 2) danger = (danger * (attackers >= 3 ? 3 : 5)) / (attackers >= 3 ? 2 : 4);
        int kingTerm = ((safety + danger) * phase) / 32;
        score += (side ? -1 : 1) * (kingTerm + active + rookFiles);
    }
    for (int i = 0; i < attacked; ++i) {
        int sq = targets[i];
        if (!support[sq]) score += (p.cells[sq] >= 'a' ? 1 : -1) * (value(p.cells[sq]) / 16);
    }
    if (score > materialScore + maxActivity) score = materialScore + maxActivity;
    if (score < materialScore - maxActivity) score = materialScore - maxActivity;
    cached = {p.key, score > 28000 ? 28000 : score < -28000 ? -28000 : score};
    return cached.score;
}

enum Bound : Byte { empty, exact, lower, upper };
struct Entry {
    Key key, context;
    Move best;
    short score;
    signed char depth;
    Byte meta; // bits 0..1: Bound, bits 2..7: search generation
    Bound bound() const { return static_cast<Bound>(meta & 3); }
    Byte gen() const { return meta >> 2; }
};
constexpr unsigned slots = 1 << 19;
Entry table[slots];
struct Frame {
    Moves moves;
    int order[capacity];
    Move pv[maxPly + 1], killer[2];
    Move quietTried[64];
    int staticEval;
    int length;
};
Frame frames[maxPly + 1];
int history[2][squares][squares];
Move counterMove[2][squares][squares];
Key past[100 + maxPly + 1];
int prior;
Key rootContext;
Key visited;
Byte searchGen;

inline bool tactical(const Position& p, Move m) {
    return promotion(m) || p.cells[capturedAt(m)] != '.';
}
// Static exchange estimate for move ordering and quiescence. Recompute x-rays after every
// exchange and reject pinned recaptures. Give checking captures, promotions and projections a full search.
int recapture(const Position& p, int target, int left) {
    int cheapest = infinity;
    Move best = 0;
    visitAttackers(p, target, p.side, [&](int a, bool projected) {
        char k = kind(p.cells[a]);
        int cost = value(k);
        if (cost >= cheapest || !allowedVictim(k, p.cells[target], p.side)) return false;
        Move reply = pack(a, target, promotes(k, target, p.side) ? 1 : 0, projected);
        if (kind(p.cells[target]) != 'K' && !legalAfter(play(p, reply))) return false;
        cheapest = cost;
        best = reply;
        return cost == value('P');
    });
    if (!best) return 0;
    int gain = value(p.cells[target]) + (promotion(best) ? value('Q') - value('P') : 0);
    if (left > 1 && cheapest != value('K')) gain -= recapture(play(p, best), target, left - 1);
    return gain > 0 ? gain : 0;
}
inline int priority(const Position& p, Move m, Move hashMove, Move counter, const Frame& f) {
    if (kind(p.cells[capturedAt(m)]) == 'K') return 2000000;
    if (m == hashMove) return 1000000;
    if (tactical(p, m)) {
        int gain = value(p.cells[capturedAt(m)]) + (promotion(m) ? value(promotions[option(m)]) : 0);
        int cost = value(p.cells[from(m)]);
        // Mark potentially losing captures for lazy SEE verification before killers.
        if (gain < cost && cost != value('K')) return 120000 + 32 * gain - cost;
        return 200000 + 32 * gain - cost;
    }
    if (m == f.killer[0]) return 90000;
    if (m == f.killer[1]) return 80000;
    if (m == counter) return 75000;
    return history[p.side][from(m)][to(m)] + (castle(m) ? 3500 : 0)
        + (cluster[to(m)] == p.side && kind(p.cells[from(m)]) != 'P' ? 700 : 0);
}
inline void updateHistory(int side, Move m, int delta) {
    int& h = history[side][from(m)][to(m)];
    int clamped = delta > 16000 ? 16000 : delta < -16000 ? -16000 : delta;
    h += clamped - (h * __builtin_abs(clamped)) / 16000;
}
inline int mateAdjusted(int score, int ply) {
    return score >= mateBand ? score + ply : score <= -mateBand ? score - ply : score;
}
inline Position playNull(const Position& p) {
    Position q = p;
    q.key ^= state(p);
    q.side ^= 1;
    q.epPawn = q.epSteps = 0;
    q.quiet = 0;
    q.key ^= state(q);
    return q;
}

// Negamax with PVS, Null-Move Pruning, Reverse Futility Pruning, IIR, Check Extensions,
// Futility/Late-Move Pruning, Countermoves, and History Gravity.
Move preferred;
int search(const Position& p, const Base& base, int depth, int ply, int alpha, int beta,
           Key context, Move prevMove, bool allowNull) {
    ++visited;
#ifdef __wasm__
    if ((visited & 4095) == 0) progress(double(visited));
#endif
    Frame& f = frames[ply];
    f.length = 0;
    if (!hasKing(p, p.side)) return ply - win;
    if (!hasKing(p, p.side ^ 1)) return win - ply;
    // Under King-Capture rules, if the side to move can capture the opposing King
    // right now (including with a pinned piece), that immediately wins the game.
    if (ply > 0 && checked(p, p.side ^ 1)) {
        if (ply == 1) {
            generate<true>(p, f.moves);
            for (int i = 0; i < f.moves.count; ++i) {
                if (kind(p.cells[capturedAt(f.moves.list[i])]) == 'K') {
                    f.pv[0] = f.moves.list[i];
                    f.length = 1;
                    break;
                }
            }
        }
        return win - ply - 1;
    }
    int index = prior + ply;
    int occurrences = 1;
    for (int i = index - 2; i >= 0 && i >= index - p.quiet; i -= 2)
        occurrences += past[i] == p.key;
    past[index] = p.key;

    bool isPv = beta > alpha + 1;
    // Mate-distance pruning: an immediate King capture or mate-in-1 scores win - ply - 1.
    int maxPossible = win - ply - 1;
    if (ply > 0) {
        if (beta > maxPossible) {
            beta = maxPossible;
            if (alpha >= beta) return beta;
        }
        int minPossible = ply - win;
        if (alpha < minPossible) {
            alpha = minPossible;
            if (alpha >= beta) return alpha;
        }
    }
    Entry& entry = table[p.key & (slots - 1)];
    Move hint = !ply && preferred ? preferred : entry.key == p.key ? entry.best : 0;
    // Never reuse a score across different reversible histories or quiet counts.
    Key tag = context ^ mix(p.quiet + 1);
    if (ply && entry.key == p.key && entry.bound() != empty && entry.context == tag &&
        entry.depth >= depth && !isPv) {
        int score = mateAdjusted(entry.score, -ply);
        if (entry.bound() == exact || (entry.bound() == lower && score >= beta) ||
            (entry.bound() == upper && score <= alpha)) return score;
    }

    bool check = checked(p, p.side);
    bool capturesOnly = depth <= 0 && !check;
    bool horizon = ply >= maxPly || depth <= -extra;
    // Avoid a second legality pass on full searches. A draw or stand-pat
    // cutoff still requires a legal move, otherwise mate/stalemate wins.
    if (horizon || result(p, true, check, occurrences) != ongoing) {
        bool canSurvive = hasSurvivalMove(p);
        Result outcome = result(p, canSurvive, check, occurrences);
        if (outcome != ongoing) return (outcome == mate || outcome == kingCaptured) ? ply - win : 0;
    }
    int originalAlpha = alpha, best = -infinity;
    int staticEval = -infinity;
    if (capturesOnly || horizon) {
        best = (p.side ? -1 : 1) * evaluate(p, base, horizon ? infinity : beta);
        f.staticEval = best;
        if (horizon) return best;
        if (best >= beta) return hasSurvivalMove(p) ? best : (check ? ply - win : 0);
        if (best > alpha) alpha = best;
    } else if (!check) {
        staticEval = (p.side ? -1 : 1) * evaluate(p, base, infinity);
        f.staticEval = staticEval;
        bool improving = ply >= 2 && frames[ply - 2].staticEval != -infinity &&
                         staticEval > frames[ply - 2].staticEval;

        // Reverse Futility Pruning (static null move) on non-PV frontier nodes.
        // Skip in pure pawn endgames (phase == 0) where single pawn pushes swing by a Queen.
        if (!isPv && ply > 0 && base.phase > 0 && depth <= 4 && __builtin_abs(beta) < mateBand) {
            int rfpMargin = (improving ? 85 : 115) * depth;
            if (staticEval - rfpMargin >= beta) return staticEval - rfpMargin;
        }

        // Null-Move Pruning with Zugzwang safety (requires non-pawn material).
        if (!isPv && ply > 0 && allowNull && depth >= 3 && staticEval >= beta &&
            __builtin_abs(beta) < mateBand && (base.nonPawn[p.side] >= 2 || base.phase >= 6)) {
            int R = 2 + depth / 5 + (staticEval - beta >= 220 ? 1 : 0);
            if (R > depth - 1) R = depth - 1;
            Position nullChild = playNull(p);
            int nullScore = -search(nullChild, base, depth - 1 - R, ply + 1, -beta, -beta + 1, 0, 0, false);
            if (nullScore >= beta) return nullScore >= mateBand ? beta : nullScore;
        }

        // Internal Iterative Reduction when no hash move is available at deeper nodes.
        if (ply > 0 && depth >= 4 && !hint) --depth;
    } else {
        f.staticEval = -infinity;
    }

    if (ply == 0 && rootCount) {
        f.moves.count = rootCount;
        const Move* roots = output();
        for (int i = 0; i < rootCount; ++i) f.moves.list[i] = roots[i];
    } else if (capturesOnly) generate<true>(p, f.moves);
    else generate(p, f.moves);

    Move counter = prevMove ? counterMove[p.side][from(prevMove)][to(prevMove)] : 0;
    int n = f.moves.count;
    for (int i = 0; i < n; ++i)
        f.order[i] = priority(p, f.moves.list[i], hint, counter, f);

    bool improving = !check && !capturesOnly && ply >= 2 &&
                     frames[ply - 2].staticEval != -infinity &&
                     staticEval > frames[ply - 2].staticEval;
    Move bestMove = 0;
    int searched = 0, quietCount = 0;
    for (int i = 0; i < n; ++i) {
        int top = i;
        for (int j = i + 1; j < n; ++j) if (f.order[j] > f.order[top]) top = j;
        Move m = f.moves.list[top];
        int ord = f.order[top];
        // Lazy SEE: only verify potentially losing captures once they reach the front.
        if (ord >= 110000 && ord < 180000 && m != hint && tactical(p, m)) {
            int gain = value(p.cells[capturedAt(m)]) + (promotion(m) ? value(promotions[option(m)]) : 0);
            int cost = value(p.cells[from(m)]);
            if (recapture(play(p, m), to(m), 6) > gain) {
                f.order[top] = -50000 + gain - cost;
                --i;
                continue;
            }
            ord = f.order[top] = 200000 + 32 * gain - cost;
        }
        bool losing = ord < 0;
        f.moves.list[top] = f.moves.list[i];
        f.order[top] = f.order[i];

        bool isTac = tactical(p, m);
        bool isProj = (m >> 24) != 0;
        bool isCastle = castle(m);

        // Capturing the opponent's King (even by a pinned piece) wins immediately.
        if (kind(p.cells[capturedAt(m)]) == 'K') {
            best = win - ply - 1;
            bestMove = m;
            f.pv[0] = m;
            f.length = 1;
            ++searched;
            break;
        }

        Position child = play(p, m);
        if (checked(child, p.side)) {
            // At interior plies, suicide moves are never survival moves; if no safe move
            // exists, searched stays 0 so checkmate/stalemate is detected immediately.
            if (ply > 0) continue;
            // At root (e.g. GameReviewer single-move blunder probe), score exact loss to King capture.
            int suicide = 2 - win;
            if (suicide <= best) continue;
        }
        bool givesCheck = checked(child, child.side);
        if (capturesOnly && losing && !promotion(m) && !isProj && !givesCheck) continue;

        // Forward pruning of late quiet non-checking, non-projected moves at shallow non-PV nodes.
        // Never prune pure pawn endgames or advanced pawns near promotion.
        bool nearPromo = kind(p.cells[from(m)]) == 'P' &&
                         __builtin_abs(promoRowFor(to(m) % 10, p.side) - to(m) / 10) <= 2;
        if (!isPv && ply > 0 && base.phase > 0 && !check && !capturesOnly && searched > 0 && !nearPromo &&
            !isTac && !givesCheck && !isCastle && !isProj && m != f.killer[0] && m != f.killer[1] && m != counter) {
            // Futility pruning at depth <= 2.
            if (depth <= 2 && staticEval + 125 * depth + (improving ? 35 : 0) <= alpha && __builtin_abs(alpha) < mateBand)
                continue;
            // Late move pruning at depth <= 3.
            if (depth <= 3 && quietCount >= (improving ? 6 : 4) + depth * depth)
                continue;
        }

        Base childBase = update(base, p, m, child);
        Key childContext = child.quiet ? context + mix(p.key) : 0;
        // Extend checking moves at interior nodes to resolve Wizard/Queen mating nets cleanly.
        int ext = (ply > 0 && depth >= 1 && givesCheck && ply < maxDepth) ? 1 : 0;
        int nextDepth = depth - 1 + ext;

        int score;
        if (!searched) {
            score = -search(child, childBase, nextDepth, ply + 1, -beta, -alpha, childContext, m, true);
        } else {
            // Reduce only late quiet moves, and re-search every improvement.
            int reduction = 0;
            // Search every first move through a complete three-ply tactic.
            // Quiet Wizard setups can force mate without giving check.
            if (depth >= 3 && (ply || depth > 3) && searched >= 3 && !check && !isCastle && !isTac && !givesCheck) {
                reduction = 1 + (searched >= 7 && depth >= 4) + (searched >= 16 && depth >= 6);
                if (!isPv && depth >= 5 && searched >= 5) ++reduction;
                if (!improving && !isPv && depth >= 4) ++reduction;
                if (m == f.killer[0] || m == f.killer[1] || m == counter) --reduction;
                int hist = history[p.side][from(m)][to(m)];
                if (hist >= 5000) --reduction;
                else if (hist <= -4000 && !isPv) ++reduction;
                if (isProj && reduction > 1) --reduction;
                if (reduction < 0) reduction = 0;
                if (reduction > nextDepth - 1) reduction = nextDepth > 1 ? nextDepth - 1 : 0;
            }
            score = -search(child, childBase, nextDepth - reduction, ply + 1, -alpha - 1, -alpha, childContext, m, true);
            if (reduction && score > alpha)
                score = -search(child, childBase, nextDepth, ply + 1, -alpha - 1, -alpha, childContext, m, true);
            if (score > alpha && score < beta)
                score = -search(child, childBase, nextDepth, ply + 1, -beta, -alpha, childContext, m, true);
        }
        ++searched;
        if (!isTac && quietCount < 64) f.quietTried[quietCount++] = m;
        if (score <= best) continue;
        best = score;
        bestMove = m;
        if (score <= alpha) continue;
        alpha = score;
        f.pv[0] = m;
        const Frame& reply = frames[ply + 1];
        f.length = reply.length + 1;
        for (int j = 0; j < reply.length; ++j) f.pv[1 + j] = reply.pv[j];
        // An unavoidable King capture at the shortest possible distance is unbeatable at this ply.
        if (score >= maxPossible) break;
        if (alpha >= beta) {
            if (depth > 0 && !isTac) {
                if (m != f.killer[0]) { f.killer[1] = f.killer[0]; f.killer[0] = m; }
                if (prevMove) counterMove[p.side][from(prevMove)][to(prevMove)] = m;
                int bonus = depth * depth * 32;
                updateHistory(p.side, m, bonus);
                // Penalize earlier quiet moves that failed to produce a cutoff.
                for (int q = 0; q < quietCount - 1; ++q)
                    updateHistory(p.side, f.quietTried[q], -bonus);
            }
            break;
        }
    }
    if (!searched && capturesOnly && !hasSurvivalMove(p)) return check ? ply - win : 0;
    if (!searched && !capturesOnly) {
        Result outcome = result(p, false, check, occurrences);
        return (outcome == mate || outcome == kingCaptured) ? ply - win : 0;
    }
    // A partial root (parallel search, MultiPV or bot probe) cannot supply a
    // bound for an unrestricted occurrence of the same position.
    if (!(ply == 0 && rootCount) &&
        (entry.bound() == empty || entry.gen() != searchGen || entry.depth <= depth || (entry.key != p.key && depth > 0))) {
        Bound bound = best <= originalAlpha ? upper : best >= beta ? lower : exact;
        entry = {p.key, tag, bestMove, short(mateAdjusted(best, ply)), static_cast<signed char>(depth),
                 static_cast<Byte>(bound | (searchGen << 2))};
    }
    return best;
}
} // namespace

// A worker can keep its table and ordering hints across requests. Always
// rebuild the branch history. windowSearch uses mover-relative windows,
// while iteration returns a White-relative score to the bot.
extern "C" {
void beginSearch() {
    prior = 0;
    rootContext = 0;
    visited = 0;
    searchGen = (searchGen + 1) & 63;
}
void remember() {
    if (prior < 100) {
        past[prior++] = current.key;
        rootContext += mix(current.key);
    }
}
int windowSearch(int depth, int count, int alpha, int beta, Move first) {
    if (count < 0 || count > capacity) return infinity;
    rootCount = count;
    if (depth < 1 || depth > maxDepth) return infinity;
    preferred = first;
    return search(current, totals(current), depth, 0, alpha, beta, rootContext, 0, true);
}
int iteration(int depth, int count) {
    int score = windowSearch(depth, count, -infinity, infinity, 0);
    return current.side ? -score : score;
}
Move* variation() {
    Frame& root = frames[0];
    root.pv[root.length] = 0;
    return root.pv;
}
double nodes() { return visited; }
}
