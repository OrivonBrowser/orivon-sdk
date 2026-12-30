/* CLOCK_MONOTONIC should count from about the start of the machine, as on Linux, where (float) seconds keeps fractions.
 * In the page it counts from 1970: GTK's demo path_walk (25.f * frame_time) draws one arrow a contour instead of 500. */
#include <stdio.h>
#include <time.h>
int main (void) {
  struct timespec t;
  clock_gettime (CLOCK_MONOTONIC, &t);
  printf ("%s monotonic-since-boot %lld s\n", t.tv_sec < 100000000 ? "ok" : "not ok", (long long) t.tv_sec);
  return 0;
}
