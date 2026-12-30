// Records for twelve seconds and says every half second what came. The microphone is taken away meanwhile and another
// put in its place (pactl, from outside): a daemon moves the stream to it.
#include <pulse/simple.h>
#include <pulse/error.h>
#include <math.h>
#include "common.h"
int main(void) {
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 1 };
  int err = 0;
  pa_simple *s = pa_simple_new(NULL, "gone", PA_STREAM_RECORD, NULL, "r", &spec, NULL, NULL, &err);
  if (!s) { check("mic.gone_open", 0, "%s", pa_strerror(err)); return 1; }
  static short b[24000];
  double t0 = now(), last = 0;
  for (int i = 0; i < 24; i++) {
    if (pa_simple_read(s, b, sizeof b, &err) < 0) { printf("# read failed: %s at %.1f\n", pa_strerror(err), now() - t0); break; }
    double sum = 0;
    for (int f = 0; f < 24000; f++) sum += (b[f] / 32768.0) * (b[f] / 32768.0);
    last = sqrt(sum / 24000);
    printf("# chunk %d at %.1f rms %.3f\n", i, now() - t0, last);
    fflush(stdout);
  }
  check("mic.follows_the_new_device", last > 0.05, "rms %.3f at the end", last);
  printf("# done\n");
  return 0;
}
