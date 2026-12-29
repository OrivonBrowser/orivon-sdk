// One line a check: "ok <claim>" or "not ok <claim> <what was seen>". The same source runs on Linux and in a tab.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <time.h>
#include <unistd.h>

__attribute__((format(printf, 3, 4)))
static void check(const char *id, int holds, const char *fmt, ...) {
  if (holds) { printf("ok %s\n", id); fflush(stdout); return; }
  va_list a;
  printf("not ok %s ", id);
  va_start(a, fmt);
  vprintf(fmt, a);
  va_end(a);
  printf("\n");
  fflush(stdout);
}

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec / 1e9;
}
