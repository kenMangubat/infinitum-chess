#include "../rules/movement.hpp"

using namespace rules;
extern Position current;
extern "C" Move* output();
static int rootCount;
#ifdef __wasm__
extern "C" __attribute__((import_module("env"), import_name("progress"))) void progress(double nodes);
#endif

namespace {
constexpr int maxDepth = 17, extra = 6, maxPly = maxDepth + extra;
constexpr int win = 30000, mateBand = win - maxPly, infinity = 32000;

int value(char piece) {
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

// Heuristic centipawns, always scored for White. The phase and material
// terms are updated from changed squares. Castling can overlap both origins.
struct Base {
    int score = 0, phase = 0;
    Key pawns = 0;
    void change(char pc, int i, int delta) {
        if (pc < 'A') return;
        char k = kind(pc);
        if (k == 'P') pawns ^= pieces[i][int(pc)];
        if (k == 'K') return;
        int x = i % 10, y = i / 10;
        int center = (x < 5 ? x : 9 - x) + (y < 5 ? y : 9 - y);
        int weight = k == 'N' ? 5 : k == 'B' ? 2 : 1;
        score += (pc >= 'a' ? -delta : delta) * (value(pc) + center * weight);
        if (k != 'P') phase += delta * (k == 'Q' || k == 'W' ? 4 : k == 'R' ? 2 : 1);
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

struct PawnScore { Key key; int opening, ending; };
PawnScore pawnCache[4096];
PawnScore structure(const Position& p, Key key) {
    PawnScore& e = pawnCache[key & 4095];
    if (e.key == key) return e;
    e = {key, 0, 0};
    unsigned ranks[2][12] = {};
    for (int i = 0; i < squares; ++i)
        if (kind(p.cells[i]) == 'P') ranks[p.cells[i] == 'p'][1 + i % 10] |= 1u << (i / 10);
    for (int s = 0; s < 2; ++s) {
        int sign = s ? -1 : 1;
        for (int f = 1; f <= 10; ++f) {
            unsigned column = ranks[s][f];
            if (!column) continue;
            unsigned neighbors = ranks[s][f-1] | ranks[s][f+1];
            const auto& other = ranks[1-s];
            unsigned blockers = other[f-1] | other[f] | other[f+1];
            while (column) {
                int row = __builtin_ctz(column);
                int advance = s ? row : 9 - row;
                unsigned ahead = s ? (2048u - (2u << row)) : (1u << row) - 1;
                bool passed = !((blockers | ranks[s][f]) & ahead);
                bool linked = (neighbors & ((7u << row) >> 1)) != 0;
                int shape = (!neighbors ? -11 : linked ? 9 : 0) - (column & (column-1) ? 14 : 0);
                int bonus = advance * advance;
                e.opening += sign * (shape + bonus / 2 + (passed ? bonus / 2 : 0));
                e.ending += sign * (shape + bonus + (passed ? 2 * bonus : 0));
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
    return (stronger ? -1 : 1) * (8 * edge - 12 * (dx + dy) - 12 * escapes);
}

struct EvalEntry { Key key; int score; };
EvalEntry evaluations[1 << 16];
int evaluate(const Position& p, const Base& b, int beta) {
    EvalEntry& cached = evaluations[p.key & 65535];
    if (cached.key == p.key) return cached.score;
    int phase = b.phase < 32 ? b.phase : 32;
    PawnScore pawn = structure(p, b.pawns);
    int score = b.score + (pawn.opening * phase + pawn.ending * (32-phase)) / 32;
    if (!b.pawns && b.phase <= 8 && __builtin_abs(b.score) >= 500)
        score += conversion(p, b.score < 0);
    // Bound activity so a decisive material advantage can trigger a cheap
    // stand-pat cutoff. Never cache a bound as a static evaluation.
    constexpr int maxActivity = 160;
    int materialScore = score;
    int lowerBound = (p.side ? -score : score) - maxActivity;
    if (lowerBound >= beta && lowerBound <= 28000) return p.side ? -lowerBound : lowerBound;
    // Mobility is pseudo-legal. Count a projected destination only once,
    // using exactly the same blockers and Wizard immunity as move generation.
    int attacked = 0;
    Byte targets[squares];
    Byte seen[squares] = {}, support[squares] = {}, pressure[squares] = {};
    for (int side = 0; side < 2; ++side) {
        int king = p.king[side], enemy = p.king[1-side];
        int x = king % 10, y = king / 10;
        int center = (x < 5 ? x : 9-x) + (y < 5 ? y : 9-y);
        int safety = (p.castled & (1 << side) ? 28 : 0) - 4 * center;
        for (int d = 0; d < 8; ++d) {
            int j = next[king][d];
            if (j >= 0 && p.cells[j] == color('P',side)) safety += 9;
        }
        int active = 0, danger = 0;
        for (int w = 0; w < 2; ++w) {
            Key mask = p.occupied[side][w];
            while (mask) {
                int a = 64*w + __builtin_ctzll(mask);
                mask &= mask - 1;
                char k = kind(p.cells[a]);
                int weight = k == 'N' ? 4 : k == 'B' ? 3 : k == 'R' ? 2 : 1;
                destinations(p, side, a, k, [&](int j, bool projected, int victimAt) {
                    char victim = p.cells[victimAt];
                    if (ours(victim, side)) {
                        if (k != 'K' || kind(victim) != 'W') support[j] = 1;
                        return;
                    }
                    if (!allowedVictim(k, victim, side)) return;
                    if (victim != '.' && !pressure[victimAt]) {
                        pressure[victimAt] = 1;
                        targets[attacked++] = victimAt;
                    }
                    if (seen[j] == a + 1) return;
                    seen[j] = a + 1;
                    if (k != 'K') active += weight;
                    if (projected) active += victim != '.' ? 5 : 1;
                    if (k != 'K' && k != 'P' && (j/10 - enemy/10 + 1u) <= 2 &&
                        (j%10 - enemy%10 + 1u) <= 2)
                        danger += k == 'W' ? 11 : k == 'Q' ? 6 : 3;
                });
            }
        }
        int kingTerm = (safety * phase + 5 * center * (32-phase)) / 32;
        score += (side ? -1 : 1) * (kingTerm + active + danger);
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
    Bound bound;
};
constexpr unsigned slots = 1 << 18;
Entry table[slots];
struct Frame {
    Moves moves;
    int order[capacity];
    Move pv[maxPly + 1], killer[2];
    int length;
};
Frame frames[maxPly + 1];
int history[2][squares][squares];
Key past[100 + maxPly + 1];
int prior;
Key rootContext;
Key visited;

bool tactical(const Position& p, Move m) {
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
        if (!legalAfter(play(p, reply))) return false;
        cheapest = cost;
        best = reply;
        return cost == value('P');
    });
    if (!best) return 0;
    int gain = value(p.cells[target]) + (promotion(best) ? value('Q') - value('P') : 0);
    if (left > 1 && cheapest != value('K')) gain -= recapture(play(p, best), target, left - 1);
    return gain > 0 ? gain : 0;
}
int priority(const Position& p, Move m, Move hashMove, const Frame& f) {
    if (m == hashMove) return 1000000;
    if (tactical(p, m)) {
        int gain = value(p.cells[capturedAt(m)]) + (promotion(m) ? value(promotions[option(m)]) : 0);
        int cost = value(p.cells[from(m)]);
        // An exchange on a cluster can continue on a different square.
        // Leave it to legal search instead of pruning on a single-square estimate.
        if (cluster[to(m)] < 0 && gain < cost && cost != value('K') && recapture(play(p, m), to(m), 6) > gain)
            return -50000 + gain - cost;
        return 100000 + 32 * gain - cost;
    }
    if (m == f.killer[0]) return 90000;
    if (m == f.killer[1]) return 80000;
    return history[p.side][from(m)][to(m)] + (castle(m) ? 3000 : 0)
        + (cluster[to(m)] == p.side && kind(p.cells[from(m)]) != 'P' ? 600 : 0);
}
int mateAdjusted(int score, int ply) {
    return score >= mateBand ? score + ply : score <= -mateBand ? score - ply : score;
}

// Negamax with a principal-variation window. At the horizon, search captures,
// promotions and all required check evasions, with a finite extension budget.
Move preferred;
int search(const Position& p, const Base& base, int depth, int ply, int alpha, int beta, Key context) {
    ++visited;
#ifdef __wasm__
    if ((visited & 32767) == 0) progress(double(visited));
#endif
    Frame& f = frames[ply];
    f.length = 0;
    int index = prior + ply;
    int occurrences = 1;
    for (int i = index - 2; i >= 0 && i >= index - p.quiet; i -= 2)
        occurrences += past[i] == p.key;
    past[index] = p.key;

    Entry& entry = table[p.key & (slots - 1)];
    Move hint = !ply && preferred ? preferred : entry.key == p.key ? entry.best : 0;
    // Never reuse a score across different reversible histories or quiet counts.
    Key tag = context ^ mix(p.quiet + 1);
    if (ply && entry.key == p.key && entry.bound != empty && entry.context == tag &&
        (depth > 0 ? entry.depth >= depth : entry.depth == depth) && beta == alpha + 1) {
        int score = mateAdjusted(entry.score, -ply);
        if (entry.bound == exact || (entry.bound == lower && score >= beta) ||
            (entry.bound == upper && score <= alpha)) return score;
    }

    bool check = checked(p, p.side);
    bool capturesOnly = depth <= 0 && !check;
    bool horizon = ply >= maxPly || depth <= -extra;
    // Avoid a second legality pass on full searches. A draw or stand-pat
    // cutoff still requires a legal move, otherwise mate/stalemate wins.
    if (horizon || result(p, true, check, occurrences) != ongoing) {
        bool canMove = generate<false, true>(p, f.moves);
        Result outcome = result(p, canMove, check, occurrences);
        if (outcome != ongoing) return outcome == mate ? ply - win : 0;
    }
    int originalAlpha = alpha, best = -infinity;
    if (capturesOnly || horizon) {
        best = (p.side ? -1 : 1) * evaluate(p, base, horizon ? infinity : beta);
        if (horizon) return best;
        if (best >= beta) return generate<false, true>(p, f.moves) ? best : 0;
        if (best > alpha) alpha = best;
    }
    if (ply == 0 && rootCount) {
        f.moves.count = rootCount;
        const Move* roots = output();
        for (int i = 0; i < rootCount; ++i) f.moves.list[i] = roots[i];
    } else if (capturesOnly) generate<true>(p, f.moves);
    else generate(p, f.moves);
    int n = f.moves.count;
    for (int i = 0; i < n; ++i)
        f.order[i] = priority(p, f.moves.list[i], hint, f);

    Move bestMove = 0;
    int searched = 0;
    for (int i = 0; i < n; ++i) {
        int top = i;
        for (int j = i + 1; j < n; ++j) if (f.order[j] > f.order[top]) top = j;
        bool losing = f.order[top] < 0;
        Move m = f.moves.list[top];
        f.moves.list[top] = f.moves.list[i];
        f.order[top] = f.order[i];
        Position child = play(p, m);
        if (!legalAfter(child)) continue;
        if (capturesOnly && losing && !promotion(m) && !(m >> 24) && !checked(child, child.side)) continue;
        Base childBase = update(base, p, m, child);
        Key childContext = child.quiet ? context + mix(p.key) : 0;
        int score;
        if (!searched) {
            score = -search(child, childBase, depth - 1, ply + 1, -beta, -alpha, childContext);
        } else {
            // Reduce only late quiet moves, and re-search every improvement.
            int reduction = 0;
            // Search every first move through a complete three-ply tactic.
            // Quiet Wizard setups can force mate without giving check.
            if (depth >= 3 && (ply || depth > 3) && searched >= 3 && !check && !castle(m) && !tactical(p, m)
                && !checked(child, child.side)) {
                reduction = 1 + (searched >= 8 && depth >= 4) + (searched >= 18 && depth >= 6);
                if (beta == alpha + 1 && depth >= 5 && searched >= 6) ++reduction;
                if (m == f.killer[0] || m == f.killer[1] || history[p.side][from(m)][to(m)] >= 6000)
                    --reduction;
                if (m >> 24 && reduction > 1) --reduction;
            }
            score = -search(child, childBase, depth - 1 - reduction, ply + 1, -alpha - 1, -alpha, childContext);
            if (reduction && score > alpha)
                score = -search(child, childBase, depth - 1, ply + 1, -alpha - 1, -alpha, childContext);
            if (score > alpha && score < beta)
                score = -search(child, childBase, depth - 1, ply + 1, -beta, -alpha, childContext);
        }
        ++searched;
        if (score <= best) continue;
        best = score;
        bestMove = m;
        if (score <= alpha) continue;
        alpha = score;
        f.pv[0] = m;
        const Frame& reply = frames[ply + 1];
        f.length = reply.length + 1;
        for (int j = 0; j < reply.length; ++j) f.pv[1 + j] = reply.pv[j];
        // A mate on this move is the best possible score at this ply.
        if (score == win - ply - 1) break;
        if (alpha >= beta) {
            if (depth > 0 && !tactical(p, m)) {
                if (m != f.killer[0]) { f.killer[1] = f.killer[0]; f.killer[0] = m; }
                int& h = history[p.side][from(m)][to(m)];
                h += depth * depth * (60000 - h) / 1024;
            }
            break;
        }
    }
    if (!searched && capturesOnly && !generate<false, true>(p, f.moves)) return 0;
    if (!searched && !capturesOnly)
        return result(p, false, check, occurrences) == mate ? ply - win : 0;
    // A partial root (parallel search, MultiPV or bot probe) cannot supply a
    // bound for an unrestricted occurrence of the same position.
    if (!(ply == 0 && rootCount) && (entry.bound == empty || entry.depth <= depth || (entry.key != p.key && depth > 0))) {
        Bound bound = best <= originalAlpha ? upper : best >= beta ? lower : exact;
        entry = {p.key, tag, bestMove, short(mateAdjusted(best, ply)), static_cast<signed char>(depth), bound};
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
    return search(current, totals(current), depth, 0, alpha, beta, rootContext);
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
