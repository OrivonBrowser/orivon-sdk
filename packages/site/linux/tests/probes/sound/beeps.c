// Four 100 ms beeps two seconds apart, each played through a drain: the gaps between their starts at the speakers must be the
// program's, though the sound device sleeps between them. judge_beeps.py reads the recording.
#include <pulse/simple.h>
#include <math.h>
#include <unistd.h>
#include "common.h"
int main(void) {
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 1 };
  pa_simple *s = pa_simple_new(NULL, "beeps", PA_STREAM_PLAYBACK, NULL, "beeps", &spec, NULL, NULL, NULL);
  if (!s) { printf("not ok beeps.open\n"); return 1; }
  static short b[4800];
  for (int i = 0; i < 4800; i++) b[i] = 16000 * sin(2 * 3.14159265 * 700 * i / 48000);
  sleep(2);   // the press
  double t0 = now();
  for (int n = 0; n < 4; n++) {
    double a = now() - t0;
    pa_simple_write(s, b, sizeof b, NULL);
    pa_simple_drain(s, NULL);
    printf("# beep %d began %.3f drained %.3f\n", n, a, now() - t0 - a);
    usleep(2000000);
  }
  printf("# done\n");
  return 0;
}
