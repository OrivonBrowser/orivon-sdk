// A program whose sound is at rest, kept open for half a minute: "none" never connects, "idle" plays a tenth of a second and
// leaves the stream open, "corked" corks it. The processor's use of the browser is measured from outside.
#include <pulse/simple.h>
#include <pulse/pulseaudio.h>
#include <unistd.h>
#include <string.h>
#include "common.h"
int main(int argc, char **argv) {
  const char *mode = argc > 1 ? argv[1] : "idle";
  sleep(2);
  if (strcmp(mode, "none")) {
    pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 2 };
    pa_simple *s = pa_simple_new(NULL, "rest", PA_STREAM_PLAYBACK, NULL, "rest", &spec, NULL, NULL, NULL);
    static short zero[9600];
    if (!s || pa_simple_write(s, zero, sizeof zero, NULL)) return 1;
  }
  printf("# resting\n");
  fflush(stdout);
  sleep(30);
  printf("# done\n");
  return 0;
}
