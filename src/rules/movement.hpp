#pragma once

// Project rules shared by the board, bot and analysis worker.
namespace rules {
using Byte = unsigned char;
using Key = unsigned long long;
using Move = unsigned;
constexpr int squares = 100;
constexpr Byte noKing = 255;
constexpr int home[] = {92, 97, 2, 7};
constexpr char promotions[] = " QRBN";
struct Castle { int rook, kingTo, rookTo; };
constexpr Castle castles[] = {{7,6,5}, {2,3,4}, {2,4,5}};

inline char kind(char p) { return char(p & ~32); }
inline char color(char p, int side) { return char(p + 32 * side); }
inline bool ours(char p, int side) { return p >= 'A' && (p >= 'a') == side; }
constexpr int from(Move m) { return m & 255; }
constexpr int to(Move m) { return (m >> 8) & 255; }
constexpr int option(Move m) { return (m >> 16) & 255; }
constexpr bool castle(Move m) { return option(m) >= 5; }
constexpr bool promotion(Move m) { return option(m) && !castle(m); }
// Only en passant needs a separate captured square (index + 1 in bits 25..31).
constexpr Move pack(int a, int b, int opt = 0, bool projected = false, int removed = -1) {
    return a | (b << 8) | (opt << 16) | (int(projected) << 24) | (Move(removed + 1) << 25);
}
constexpr int capturedAt(Move m) { return m >> 25 ? int(m >> 25) - 1 : to(m); }

struct Position {
    char cells[squares];
    Byte side, rights, castled, quiet;
    Byte fresh, epPawn, epSteps;
    Byte king[2];
    Key key;
    // Two 64-bit words per side cover the 100 diagram indices, including holes.
    Key occupied[2][2];
};
static_assert(__builtin_offsetof(Position, epSteps) == 106);

// Square geometry and zone membership come from referenceBoard, once per instance.
inline int next[squares][16], zone[2][4], cluster[squares];
inline Byte rightsMask[squares], pawnBit[squares];
inline Key pieces[squares][128], flags[128];
inline Key mix(Key x) {
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
    x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}
inline void initialize(const char* board, const Byte* zones) {
    constexpr int dx[] = {1,-1,0,0, 1,-1,-1,1, 1,2,-1,-2,1,2,-1,-2};
    constexpr int dy[] = {0,0,1,-1, 1,-1,1,-1, 2,1,2,1,-2,-1,-2,-1};
    int bit = 0;
    for (int i = 0; i < squares; ++i) {
        // Only the eight outer starting pawns have a multi-step right.
        pawnBit[i] = kind(board[i]) == 'P' && (i < 30 || i >= 70) ? 1 << bit++ : 0;
        cluster[i] = -1;
        rightsMask[i] = 15;
        for (int d = 0; d < 16; ++d) {
            int x = i % 10 + dx[d], j = i + dx[d] + 10 * dy[d];
            next[i][d] = x < 0 || x >= 10 || j < 0 || j >= squares || board[j] == '#' ? -1 : j;
        }
        for (int c = 'A'; c <= 'z'; ++c) pieces[i][c] = mix(i * 128 + c);
    }
    for (int i = 0; i < 128; ++i) flags[i] = mix(20000 + i);
    for (int i = 0; i < 4; ++i) rightsMask[home[i]] ^= 1 << i;
    for (int i = 0; i < 8; ++i) {
        zone[i / 4][i % 4] = zones[i];
        cluster[zones[i]] = i / 4;
    }
}
inline Key state(const Position& p) {
    Key extra = p.fresh | (p.epPawn << 8) | (p.epSteps << 16);
    return flags[p.side | p.rights << 1 | p.castled << 5] ^ mix(21000 + extra);
}
inline void load(Position& p) {
    p.key = 0;
    p.king[0] = p.king[1] = noKing;
    for (auto& side : p.occupied) side[0] = side[1] = 0;
    for (int i = 0; i < squares; ++i) {
        char ch = p.cells[i];
        if (pawnBit[i] && ch != (i < 30 ? 'p' : 'P')) p.fresh &= ~pawnBit[i];
        if (ch >= 'A') p.occupied[ch >= 'a'][i >> 6] |= Key(1) << (i & 63);
        if (kind(ch) == 'K') p.king[ch == 'k'] = i;
        p.key ^= pieces[i][int(ch)];
    }
    p.key ^= state(p);
}
inline bool hasKing(const Position& p, int side) { return p.king[side] < squares; }
inline void put(Position& p, int square, char value) {
    char before = p.cells[square];
    Key bit = Key(1) << (square & 63);
    if (before >= 'A') p.occupied[before >= 'a'][square >> 6] &= ~bit;
    if (value >= 'A') p.occupied[value >= 'a'][square >> 6] |= bit;
    p.key ^= pieces[square][int(before)] ^ pieces[square][int(value)];
    p.cells[square] = value;
}

inline bool checked(const Position& p, int side);
inline int initialStride(int a, int side) {
    if (!pawnBit[a] || (a < 30) != side) return 1;
    return a / 10 == (side ? 1 : 8) ? 3 : 2;
}
inline bool canIntercept(const Position& p, int side, int b) {
    if (!p.epSteps || side != p.side) return false;
    int distance = (p.epPawn - b) * (side ? -1 : 1);
    return distance == 10 || (distance == 20 && p.epSteps == 3);
}

// Only preserve an en passant right when an opposing pawn can actually intercept.
// Under King-Capture rules, pinned pawns may still intercept legally.
inline bool hasInterception(const Position& p) {
    int step = p.side ? 10 : -10;
    for (int n = 1; n < p.epSteps; ++n) {
        int b = p.epPawn + step * n;
        for (int d = 0; d < 2; ++d) {
            int a = next[b - step][d];
            if (a >= 0 && p.cells[a] == color('P', p.side)) return true;
        }
    }
    return false;
}

// Copy-on-move restores all rights and captures on return to a parent.
inline Position play(const Position& p, Move m) {
    Position q = p;
    int a = from(m), b = to(m);
    char piece = p.cells[a];
    q.key ^= state(p);
    put(q, a, '.');
    int victim = capturedAt(m);
    char cap = p.cells[victim];
    if (victim != b) put(q, victim, '.');
    if (kind(cap) == 'K') q.king[p.side ^ 1] = noKing;
    if (castle(m)) {
        const auto c = castles[option(m) - 5];
        int base = a - 5;
        put(q, base + c.rook, '.');
        put(q, base + c.rookTo, color('R', p.side));
        q.castled |= 1 << p.side;
    }
    put(q, b, promotion(m) ? color(promotions[option(m)], p.side) : piece);
    q.rights &= rightsMask[a] & rightsMask[victim];
    q.fresh &= ~(pawnBit[a] | pawnBit[b] | pawnBit[victim]);
    if (kind(piece) == 'K') {
        q.king[p.side] = b;
        q.rights &= p.side ? 3 : 12;
    }
    q.quiet = kind(piece) == 'P' || cap != '.' ? 0 : p.quiet + 1;
    q.side ^= 1;
    q.epPawn = q.epSteps = 0;
    if (kind(piece) == 'P' && __builtin_abs(b - a) >= 20 && hasKing(q, q.side)) {
        q.epPawn = b;
        q.epSteps = __builtin_abs(b - a) / 10;
        if (!hasInterception(q)) q.epPawn = q.epSteps = 0;
    }
    q.key ^= state(q);
    return q;
}

// Physical occupants block rays. Empty cluster cells are additional
// origins only for non-pawns belonging to that cluster's owner (0=White, 1=Black).
inline bool attacks(char k, int d, bool adjacent, int side) {
    if (d >= 8) return k == 'N';
    if (k == 'K') return adjacent;
    if (k == 'P') return adjacent && (side ? d == 5 || d == 7 : d == 4 || d == 6);
    return k == 'Q' || k == 'W' || (d < 4 ? k == 'R' : k == 'B');
}
// Stop as soon as the visitor accepts an attacker. Geometric threats and
// exchange probes share the same ray, jump and zone traversal.
template<class Visit>
inline bool visitAttackers(const Position& p, int target, int enemy, Visit visit) {
    for (int d = 0; d < 16; ++d) {
        int first = next[target][d];
        for (int j = first; j >= 0; j = next[j][d]) {
            char ch = p.cells[j];
            if (ch != '.') {
                if (ours(ch, enemy) && attacks(kind(ch), d, j == first, enemy) && visit(j, false)) return true;
                break;
            }
            if (cluster[j] == enemy) {
                for (int z : zone[enemy]) {
                    char piece = p.cells[z];
                    if (ours(piece, enemy) && kind(piece) != 'P' && attacks(kind(piece), d, j == first, enemy) && visit(z, true)) return true;
                }
            }
            if (d >= 8) break;
        }
    }
    return false;
}

inline bool checked(const Position& p, int side) {
    return hasKing(p, side) && visitAttackers(p, p.king[side], side ^ 1, [](int, bool) { return true; });
}
// King-Capture victory: any piece (including King and pinned pieces) may capture the opposing King.
// The Wizard remains immune to capture by the opposing King.
inline bool allowedVictim(char k, char victim, int side) {
    return !ours(victim, side) && !(k == 'K' && kind(victim) == 'W');
}
inline bool promotes(char k, int b, int side) {
    return k == 'P' && next[b][side ? 2 : 3] < 0;
}

// At most four extra origins in the moving side's cluster, each with
// fewer than 36 targets. Reserve space for promotion choices and castling.
constexpr int capacity = 100 * 40 + 3;
struct Moves {
    int count;
    Move list[capacity];
    void add(Move m) { list[count++] = m; }
};

inline void addCastles(const Position& p, Moves& moves) {
    int base = p.side ? 0 : 90, a = base + 5;
    if (p.king[p.side] != a || (p.castled & (1 << p.side)) ||
        !(p.rights & (p.side ? 12 : 3)) || checked(p, p.side)) return;
    for (int n = 0; n < 3; ++n) {
        auto c = castles[n];
        int r = base + c.rook, b = base + c.kingTo, delta = r > a ? 1 : -1;
        if (p.cells[r] != color('R', p.side) || !(p.rights & ~rightsMask[r])) continue;
        bool safe = true;
        for (int j = a + delta; j != r; j += delta) {
            if (p.cells[j] != '.') { safe = false; break; }
        }
        if (!safe) continue;
        for (int j = a + delta; j != b; j += delta) {
            if (visitAttackers(p, j, p.side ^ 1, [](int, bool) { return true; })) {
                safe = false;
                break;
            }
        }
        if (!safe) continue;
        // Castling safety: cannot castle out of, through, or into an attacked square.
        Move m = pack(a, b, 5 + n);
        if (!checked(play(p, m), p.side)) moves.add(m);
    }
}

// Magic Squares grant extra move/attack origins to their owner's non-pawns only.
// Captures always require attacking the target's physical square (except en passant).
template<class Add>
inline void destinations(const Position& p, int side, int a, char k, Add add) {
    if (k == 'P') {
        int forward = side ? 2 : 3;
        int limit = (p.fresh & pawnBit[a]) ? initialStride(a, side) : 1;
        int b = a;
        for (int step = 0; step < limit; ++step) {
            b = next[b][forward];
            if (b < 0 || p.cells[b] != '.') break;
            add(b, false, b);
        }
        for (int dx = 0; dx <= 1; ++dx) {
            int d = side ? (dx ? 4 : 6) : (dx ? 7 : 5);
            b = next[a][d];
            if (b < 0) continue;
            if (p.cells[b] != '.') add(b, false, b);
            else if (canIntercept(p, side, b)) add(b, false, p.epPawn);
        }
        return;
    }
    auto project = [&](int origin) {
        bool indirect = origin != a;
        int start = k == 'N' ? 8 : k == 'B' ? 4 : 0;
        int end = k == 'N' ? 16 : k == 'R' ? 4 : 8;
        for (int d = start; d < end; ++d) {
            for (int b = next[origin][d]; b >= 0; b = next[b][d]) {
                add(b, indirect, b);
                if (p.cells[b] != '.' || k == 'K' || k == 'N') break;
            }
        }
    };
    project(a);
    if (cluster[a] == side)
        for (int z : zone[side]) if (p.cells[z] == '.') project(z);
}
inline bool legalAfter(const Position& child) { return !checked(child, child.side ^ 1); }

// True if the side to move has at least one move that either captures the
// opposing King immediately (even with a pinned piece) or leaves its own King safe.
inline bool hasSurvivalMove(const Position& p) {
    if (!hasKing(p, 0) || !hasKing(p, 1)) return false;
    if (checked(p, p.side ^ 1)) return true;
    for (int word = 0; word < 2; ++word) {
        Key occupied = p.occupied[p.side][word];
        while (occupied) {
            int a = word * 64 + __builtin_ctzll(occupied);
            occupied &= occupied - 1;
            char k = kind(p.cells[a]);
            bool found = false;
            destinations(p, p.side, a, k, [&](int b, bool projected, int victimAt) {
                if (found) return;
                char victim = p.cells[victimAt];
                if (!allowedVictim(k, victim, p.side)) return;
                int removed = victimAt == b ? -1 : victimAt;
                Move m = pack(a, b, promotes(k, b, p.side) ? 1 : 0, projected, removed);
                if (legalAfter(play(p, m))) found = true;
            });
            if (found) return true;
        }
    }
    Moves castlesList;
    castlesList.count = 0;
    addCastles(p, castlesList);
    return castlesList.count > 0;
}

// Normal generation preserves the diagram order used by the board.
// Once survival is confirmed, all pseudo-legal moves (minus unsafe castles) are legal,
// allowing OTB missed checks, pinned-piece moves, and immediate King captures.
template<bool tacticalOnly = false>
inline bool generate(const Position& p, Moves& moves) {
    moves.count = 0;
    if (!hasKing(p, 0) || !hasKing(p, 1)) return false;
    if (!tacticalOnly) addCastles(p, moves);
    Byte seen[squares] = {};
    for (int word = 0; word < 2; ++word) {
        Key occupied = p.occupied[p.side][word];
        while (occupied) {
            int a = word * 64 + __builtin_ctzll(occupied);
            occupied &= occupied - 1;
            char k = kind(p.cells[a]);
            destinations(p, p.side, a, k, [&](int b, bool projected, int victimAt) {
                char victim = p.cells[victimAt];
                bool promote = promotes(k, b, p.side);
                if (tacticalOnly && !promote && victim == '.') return;
                if (!allowedVictim(k, victim, p.side)) return;
                // Keep the direct route when it duplicates an indirect route.
                if (seen[b] == a + 1) return;
                seen[b] = a + 1;
                int removed = victimAt == b ? -1 : victimAt;
                if (promote) {
                    for (int i = 1; i <= 4; ++i) moves.add(pack(a, b, i, projected, removed));
                } else moves.add(pack(a, b, 0, projected, removed));
            });
        }
    }
    return moves.count > 0;
}
inline bool insufficient(const Position& p) {
    // A single Bishop or Knight can mate through a Magic Square.
    const auto& o = p.occupied;
    return __builtin_popcountll(o[0][0] | o[1][0]) + __builtin_popcountll(o[0][1] | o[1][1]) == 2;
}
enum Result { ongoing, mate, kingCaptured, stalemate, material, repetition, fifty };
inline Result result(const Position& p, bool canSurvive, bool inCheck, int occurrences) {
    if (!hasKing(p, p.side)) return kingCaptured;
    if (!canSurvive) return inCheck ? mate : stalemate;
    if (insufficient(p)) return material;
    if (occurrences >= 3) return repetition;
    if (p.quiet >= 100) return fifty;
    return ongoing;
}
} // namespace rules
