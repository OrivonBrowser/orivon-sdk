// orivon-c++ -O2 by-value.cpp -o by-value.wasm && wasix-run by-value.wasm must print "1 2 3 4". Built by the compiler kit 0.4.0 without
// the variables of `orivon-sdk linux env` it prints "-1 -1 -1 -1": a struct handed on by value as the last act of a function is
// read from a frame that is gone. (ORIVON_BUILD=eh or pic.)
#include <cstdio>
#include <cstring>
struct Rect { int left, top, right, bottom; };
extern "C" __attribute__((noinline)) void fill(int *room, int count) { for (int i = 0; i < count; i++) room[i] = -1; asm volatile("" : : "r"(room) : "memory"); }
__attribute__((noinline)) void taken(Rect rect) {
  int room[12];
  fill(room, 12);
  std::printf("%d %d %d %d\n", rect.left, rect.top, rect.right, rect.bottom);
}
__attribute__((noinline)) void handed(const Rect &rect) { taken(rect); }
int main() { const Rect rect{1, 2, 3, 4}; handed(rect); return 0; }
