#pragma once

// Shared by the board and the analysis worker. Port of the project's current
// profile; this is not a claim that the provisional rules are tournament rules.
namespace rules {
using Byte = unsigned char;
using Key = unsigned long long;
using Move = unsigned;
constexpr int squares = 100;
constexpr int home[] = {92, 97, 2, 7};
constexpr char promotions[] = " QRBN";
struct Castle { int rook, kingTo, rookTo; };
constexpr Castle castles[] = {{7,7,6}, {7,6,5}, {2,2,3}, {2,3,4}, {2,4,5}};

inline char kind(char p) { return char(p & ~32); }
inline char color(char p, int side) { return char(p + 32 * side); }
inline bool ours(char p, int side) { return p >= 'A' && (p >= 'a') == side; }
constexpr int from(Move m) { return m & 255; }
constexpr int to(Move m) { return (m >> 8) & 255; }
constexpr int option(Move m) { return (m >> 16) & 255; }
constexpr bool castle(Move m) { return option(m) >= 5; }
constexpr bool promotion(Move m) { return option(m) && !castle(m); }
constexpr Move pack(int a, int b, int opt = 0, bool projected = false) {
    return a | (b << 8) | (opt << 16) | (int(projected) << 24);
}

struct Position {
    char cells[squares];
    Byte side, rights, castled, quiet;
    Byte king[2];
    Key key;
    // Two 64-bit words per side cover the 100 diagram indices, including holes.
    Key occupied[2][2];
};
static_assert(__builtin_offsetof(Position, quiet) == 103);

// Square geometry and zone membership come from referenceBoard, once per instance.
inline int next[squares][16], zone[2][4], zoneOwner[squares];
inline Byte rightsMask[squares];
inline Key pieces[squares][128], flags[128];
inline Key mix(Key x) {
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
    x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}
inline void initialize(const char* board, const Byte* zones) {
    constexpr int dx[] = {1,-1,0,0, 1,-1,-1,1, 1,2,-1,-2,1,2,-1,-2};
    constexpr int dy[] = {0,0,1,-1, 1,-1,1,-1, 2,1,2,1,-2,-1,-2,-1};
    for (int i = 0; i < squares; ++i) {
        zoneOwner[i] = -1;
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
        zoneOwner[zones[i]] = i / 4;
    }
}
inline Key state(const Position& p) {
    return flags[p.side | p.rights << 1 | p.castled << 5];
}
inline void load(Position& p) {
    p.key = state(p);
    for (auto& side : p.occupied) side[0] = side[1] = 0;
    for (int i = 0; i < squares; ++i) {
        char ch = p.cells[i];
        if (ch >= 'A') p.occupied[ch >= 'a'][i >> 6] |= Key(1) << (i & 63);
        if (kind(ch) == 'K') p.king[ch == 'k'] = i;
        p.key ^= pieces[i][int(ch)];
    }
}
inline void put(Position& p, int square, char value) {
    char before = p.cells[square];
    Key bit = Key(1) << (square & 63);
    if (before >= 'A') p.occupied[before >= 'a'][square >> 6] &= ~bit;
    if (value >= 'A') p.occupied[value >= 'a'][square >> 6] |= bit;
    p.key ^= pieces[square][int(before)] ^ pieces[square][int(value)];
    p.cells[square] = value;
}

// Copy-on-move: returning to the parent undoes even overlapping king/rook moves.
inline Position play(const Position& p, Move m) {
    Position q = p;
    int a = from(m), b = to(m);
    char piece = p.cells[a];
    q.key ^= state(p);
    put(q, a, '.');
    if (castle(m)) {
        const auto c = castles[option(m) - 5];
        int base = a - 5;
        put(q, base + c.rook, '.');
        put(q, base + c.rookTo, color('R', p.side));
        q.castled |= 1 << p.side;
    }
    put(q, b, promotion(m) ? color(promotions[option(m)], p.side) : piece);
    q.rights &= rightsMask[a] & rightsMask[b];
    if (kind(piece) == 'K') {
        q.king[p.side] = b;
        q.rights &= p.side ? 3 : 12;
    }
    q.quiet = kind(piece) == 'P' || (!castle(m) && p.cells[b] != '.') ? 0 : p.quiet + 1;
    q.side ^= 1;
    q.key ^= state(q);
    return q;
}

// Trace from the King outwards. A vacant enemy zone square can project
// each piece in its zone; occupied squares still stop the ray.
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
            if (zoneOwner[j] == enemy) {
                for (int z : zone[enemy]) {
                    char piece = p.cells[z];
                    if (ours(piece, enemy) && attacks(kind(piece), d, j == first, enemy) && visit(z, true)) return true;
                }
            }
            if (d >= 8) break;
        }
    }
    return false;
}

inline bool checked(const Position& p, int side) {
    return visitAttackers(p, p.king[side], side ^ 1, [](int, bool) { return true; });
}
inline bool allowedVictim(char k, char victim, int side) {
    return !ours(victim, side) && kind(victim) != 'K' && !(k == 'K' && kind(victim) == 'W');
}
inline bool promotes(char k, int b, int side) {
    return k == 'P' && next[b][side ? 2 : 3] < 0;
}

// At most 92 actual origins plus 4 virtual origin/piece pairs, each
// contributing at most 35 destinations (a promoting pawn contributes <= 12).
constexpr int capacity = 96 * 35 + 5;
struct Moves {
    int count;
    Move list[capacity];
    void add(Move m) { list[count++] = m; }
};

inline void addCastles(const Position& p, Moves& moves) {
    int base = p.side ? 0 : 90, a = base + 5;
    if (p.king[p.side] != a || (p.castled & (1 << p.side)) ||
        !(p.rights & (p.side ? 12 : 3)) || checked(p, p.side)) return;
    for (int n = 0; n < 5; ++n) {
        auto c = castles[n];
        int r = base + c.rook, b = base + c.kingTo, delta = r > a ? 1 : -1;
        if (p.cells[r] != color('R', p.side) || !(p.rights & ~rightsMask[r])) continue;
        bool safe = true;
        for (int j = a + delta; j != r; j += delta) {
            if (p.cells[j] != '.') { safe = false; break; }
        }
        if (!safe) continue;
        for (int j = a + delta; j != b; j += delta) {
            if (checked(play(p, pack(a, j)), p.side)) { safe = false; break; }
        }
        if (safe) moves.add(pack(a, b, 5 + n));
    }
}

// The evaluation can visit the same destinations without constructing moves.
// Empty pawn pushes are included, occupied diagonals are subject to the caller's
// target filter. A projected piece still blocks its own original square.
template<class Add>
inline void destinations(const Position& p, int side, int a, char k, Add add) {
    int forward = side ? 2 : 3;
    auto project = [&](int origin) {
        bool indirect = origin != a;
        if (k == 'P') {
            int one = next[origin][forward];
            if (one >= 0 && p.cells[one] == '.') add(one, indirect);
            for (int dx = 0; dx <= 1; ++dx) {
                int d = side ? (dx ? 4 : 6) : (dx ? 7 : 5);
                int b = next[origin][d];
                if (b >= 0 && p.cells[b] != '.') add(b, indirect);
            }
            return;
        }
        int start = k == 'N' ? 8 : k == 'B' ? 4 : 0;
        int end = k == 'N' ? 16 : k == 'R' ? 4 : 8;
        for (int d = start; d < end; ++d) {
            for (int b = next[origin][d]; b >= 0; b = next[b][d]) {
                add(b, indirect);
                if (p.cells[b] != '.' || k == 'K' || k == 'N') break;
            }
        }
    };
    project(a);
    if (zoneOwner[a] == side)
        for (int z : zone[side]) if (p.cells[z] == '.') project(z);
}
inline bool legalAfter(const Position& child) { return !checked(child, child.side ^ 1); }

// The early exit mode is only used to establish the existence of a legal move.
// Normal generation preserves the diagram order used by the board.
template<bool tacticalOnly = false, bool existenceOnly = false>
inline bool generate(const Position& p, Moves& moves) {
    moves.count = 0;
    if (!tacticalOnly && !existenceOnly) addCastles(p, moves);
    Byte seen[squares] = {};
    for (int word = 0; word < 2; ++word) {
        Key occupied = p.occupied[p.side][word];
        while (occupied) {
            int a = word * 64 + __builtin_ctzll(occupied);
            occupied &= occupied - 1;
            char k = kind(p.cells[a]);
            destinations(p, p.side, a, k, [&](int b, bool projected) {
                char victim = p.cells[b];
                bool promote = promotes(k, b, p.side);
                if (tacticalOnly && !promote && victim == '.') return;
                if (seen[b] == a + 1 || !allowedVictim(k, victim, p.side)) return;
                seen[b] = a + 1;
                if (promote) {
                    for (int i = 1; i <= 4; ++i) moves.add(pack(a, b, i, projected));
                } else moves.add(pack(a, b, 0, projected));
            });
            if (existenceOnly) {
                for (int i = 0; i < moves.count; ++i)
                    if (legalAfter(play(p, moves.list[i]))) return true;
                moves.count = 0;
            }
        }
    }
    if (existenceOnly) {
        addCastles(p, moves);
        for (int i = 0; i < moves.count; ++i)
            if (legalAfter(play(p, moves.list[i]))) return true;
    }
    return false;
}
inline bool insufficient(const Position& p) {
    const auto& o = p.occupied;
    if (__builtin_popcountll(o[0][0] | o[1][0]) + __builtin_popcountll(o[0][1] | o[1][1]) > 3)
        return false;
    int minors = 0;
    for (char piece : p.cells) {
        if (piece < 'A' || kind(piece) == 'K') continue;
        if ((kind(piece) != 'N' && kind(piece) != 'B') || ++minors > 1) return false;
    }
    return true;
}
enum Result { ongoing, mate, stalemate, material, repetition, fifty };
inline Result result(const Position& p, bool canMove, bool inCheck, int occurrences) {
    if (!canMove) return inCheck ? mate : stalemate;
    if (insufficient(p)) return material;
    if (occurrences >= 3) return repetition;
    if (p.quiet >= 100) return fifty;
    return ongoing;
}
} // namespace rules
