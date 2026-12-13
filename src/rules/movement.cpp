#include "movement.hpp"

// Narrow WebAssembly interface. JavaScript transfers 107 bytes per position.
// Only complete moves returned by legal() may be passed to advance().
using namespace rules;
Position current;
static Moves buffer;

extern "C" {
Position* input() { return &current; }
void setupBoard() {
    // The last 8 bytes of this setup packet follow the 100 board cells.
    auto* packet = reinterpret_cast<Byte*>(&current);
    initialize(current.cells, packet + 100);
}
int readPosition() {
    load(current);
    if (!current.epSteps) return 1;
    int start = current.epPawn + (current.side ? 10 : -10) * current.epSteps;
    return start >= 0 && start < squares && current.epSteps <= initialStride(start, 1-current.side)
        && hasInterception(current);
}
int inCheck(int side) { return checked(current, side); }
int adjudicate(int canMove, int check, int occurrences) {
    return result(current, canMove, check, occurrences);
}
int rookMove(int index) {
    auto c = castles[index];
    return c.rook | (c.rookTo << 8);
}
Move* output() { return buffer.list; }
int legal() {
    generate(current, buffer);
    int count = 0;
    for (int i = 0; i < buffer.count; ++i) {
        Move m = buffer.list[i];
        if (legalAfter(play(current, m))) buffer.list[count++] = m;
    }
    return count;
}
void advance(Move m) { current = play(current, m); }
}
