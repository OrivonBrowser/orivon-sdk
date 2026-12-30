// Plays one silent second through the simple API and never records. A site made of it asks for the microphone: the
// recording calls of libpulse are in the program's names whether or not it calls them (serve/needs.js, records()).
#include <pulse/simple.h>
#include <stdio.h>

int main(void) {
  static short silence[48000 * 2];
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 2 };
  pa_simple *s = pa_simple_new(NULL, "playonly", PA_STREAM_PLAYBACK, NULL, "p", &spec, NULL, NULL, NULL);
  if (s == NULL) return 1;
  pa_simple_write(s, silence, sizeof silence, NULL);
  pa_simple_drain(s, NULL);
  pa_simple_free(s);
  puts("# done");
  return 0;
}
