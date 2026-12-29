// Much output with no end of line, then a status line rewritten with "\r": the page must not stand still.
#include <stdio.h>
#include <string.h>
#include <time.h>
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
int main(void) {
  static char chunk[65536]; memset(chunk, 'x', sizeof chunk);
  double start = now();
  for (int i = 0; i < 900; i++) fwrite(chunk, 1, sizeof chunk, stdout);
  for (int i = 0; i < 2000; i++) { printf("\r%d%%", i); fflush(stdout); }
  double took = now() - start;
  printf("\n%s output.endless took %.1f s\n", took < 15 ? "ok" : "not ok", took);
  fflush(stdout);
  return 0;
}
