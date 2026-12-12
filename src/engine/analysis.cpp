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
        case 'N': return 315;
        case 'B': return 350;
        case 'R': return 525;
        case 'Q': return 925;
        case 'W': return 1000;
        case 'K': return 20000;
        default: return 0;
    }
}

// Heuristics in centipawns, not official piece values. Favor central activity,
// advanced pawns and usable projection squares. Keep all estimates below mate.
int evaluate(const Position& p) {
    int score = 0;
    int vacancy[2] = {};
    for (int side = 0; side < 2; ++side)
        for (int z : zone[side]) vacancy[side] += p.cells[z] == '.';
    for (int i = 0; i < squares; ++i) {
        char pc = p.cells[i];
        if (pc < 'A') continue;
        int side = pc >= 'a', x = i % 10, y = i / 10;
        int center = (x < 5 ? x : 9 - x) + (y < 5 ? y : 9 - y);
        int v = value(pc);
        if (kind(pc) == 'K') v += (p.castled & (1 << side) ? 28 : 0) - 3 * center;
        else {
            v += center * (kind(pc) == 'N' ? 5 : 2);
            if (kind(pc) == 'P') {
                int rank = side ? y : 9 - y;
                v += rank * rank;
            }
            if (zoneOwner[i] == side) v += vacancy[side] * 10;
        }
        score += side ? -v : v;
    }
    return score > 28000 ? 28000 : score < -28000 ? -28000 : score;
}

enum Bound : Byte { empty, exact, lower, upper };
struct Entry {
    Key key, context;
    Move best;
    short score;
    Byte depth;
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
    return promotion(m) || (!castle(m) && p.cells[to(m)] != '.');
}
int priority(const Position& p, Move m, Move hashMove, const Frame& f) {
    if (m == hashMove) return 1000000;
    if (tactical(p, m)) {
        int gain = value(p.cells[to(m)]) + (promotion(m) ? value(promotions[option(m)]) : 0);
        return 100000 + 32 * gain - value(p.cells[from(m)]);
    }
    if (m == f.killer[0]) return 90000;
    if (m == f.killer[1]) return 80000;
    return history[p.side][from(m)][to(m)];
}
int mateAdjusted(int score, int ply) {
    return score >= mateBand ? score + ply : score <= -mateBand ? score - ply : score;
}

// Negamax with a principal-variation window. At the horizon, search captures,
// promotions and all required check evasions, with a finite extension budget.
int search(const Position& p, int depth, int ply, int alpha, int beta, Key context) {
    ++visited;
#ifdef __wasm__
    if ((visited & 131071) == 0) progress(double(visited));
#endif
    Frame& f = frames[ply];
    f.length = 0;
    int index = prior + ply;
    int occurrences = 1;
    for (int i = index - 2; i >= 0 && i >= index - p.quiet; i -= 2)
        occurrences += past[i] == p.key;
    past[index] = p.key;

    Entry& entry = table[p.key & (slots - 1)];
    Move hint = entry.key == p.key ? entry.best : 0;
    // Never reuse a score across different reversible histories or quiet counts.
    Key tag = context ^ mix(p.quiet + 1);
    if (hint && depth > 0 && entry.context == tag && entry.depth >= depth && beta == alpha + 1) {
        int score = mateAdjusted(entry.score, -ply);
        if (entry.bound == exact || (entry.bound == lower && score >= beta) ||
            (entry.bound == upper && score <= alpha)) return score;
    }

    bool check = checked(p, p.side);
    // The worker assigns a disjoint subset of legal root moves. Deeper
    // positions always search the full move set.
    if (ply == 0 && rootCount) {
        f.moves.count = rootCount;
        const Move* roots = output();
        for (int i = 0; i < rootCount; ++i) f.moves.list[i] = roots[i];
    } else generate(p, f.moves);
    int count = f.moves.count;
    bool canMove = false;
    for (int i = 0; i < count; ++i) {
        if (legalAfter(play(p, f.moves.list[i]))) { canMove = true; break; }
    }
    Result outcome = result(p, canMove, check, occurrences);
    if (outcome != ongoing) return outcome == mate ? ply - win : 0;
    if (ply >= maxPly || depth <= -extra) return (p.side ? -1 : 1) * evaluate(p);

    int originalAlpha = alpha, best = -infinity;
    bool capturesOnly = depth <= 0 && !check;
    if (capturesOnly) {
        best = (p.side ? -1 : 1) * evaluate(p);
        if (best >= beta) return best;
        if (best > alpha) alpha = best;
    }
    int n = 0;
    for (int i = 0; i < count; ++i) {
        Move m = f.moves.list[i];
        if (capturesOnly && !tactical(p, m)) continue;
        f.moves.list[n] = m;
        f.order[n++] = priority(p, m, hint, f);
    }

    Move bestMove = 0;
    int searched = 0;
    for (int i = 0; i < n; ++i) {
        int top = i;
        for (int j = i + 1; j < n; ++j) if (f.order[j] > f.order[top]) top = j;
        Move m = f.moves.list[top];
        f.moves.list[top] = f.moves.list[i];
        f.order[top] = f.order[i];
        Position child = play(p, m);
        if (!legalAfter(child)) continue;
        Key childContext = child.quiet ? context + mix(p.key) : 0;
        int score;
        if (!searched) {
            score = -search(child, depth - 1, ply + 1, -beta, -alpha, childContext);
        } else {
            // Reduce only late quiet moves, and re-search every improvement.
            int reduction = 0;
            if (depth >= 3 && searched >= 5 && !check && !castle(m) && !tactical(p, m)
                && !checked(child, child.side)) {
                reduction = depth >= 6 && searched >= 12 ? 2 : 1;
            }
            score = -search(child, depth - 1 - reduction, ply + 1, -alpha - 1, -alpha, childContext);
            if (reduction && score > alpha)
                score = -search(child, depth - 1, ply + 1, -alpha - 1, -alpha, childContext);
            if (score > alpha && score < beta)
                score = -search(child, depth - 1, ply + 1, -beta, -alpha, childContext);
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
    if (depth > 0 && (entry.key != p.key || entry.depth <= depth)) {
        Bound bound = best <= originalAlpha ? upper : best >= beta ? lower : exact;
        entry = {p.key, tag, bestMove, short(mateAdjusted(best, ply)), Byte(depth), bound};
    }
    return best;
}
} // namespace

// Each worker owns one instance for a single analysis request. Iterations
// retain the table, killers, and history. Scores at the boundary favor White.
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
int iteration(int depth, int count) {
    if (count < 0 || count > capacity) return infinity;
    rootCount = count;
    if (depth < 1 || depth > maxDepth) return infinity;
    int score = search(current, depth, 0, -infinity, infinity, rootContext);
    return current.side ? -score : score;
}
Move* variation() {
    Frame& root = frames[0];
    root.pv[root.length] = 0;
    return root.pv;
}
double nodes() { return visited; }
}
