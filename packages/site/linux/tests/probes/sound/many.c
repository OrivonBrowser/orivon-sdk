// Thirty-two streams, started corked and uncorked together, fed as a program feeds them.
#include <pulse/pulseaudio.h>
#include "common.h"
static pa_mainloop *ml;
static int under, over, start;
static double t0;
static void on_under(pa_stream *s, void *u) { (void)s; (void)u; under++; printf("# under %ld at %.3f\n", (long)u, now() - t0); }
static short zero[1 << 20];
static void on_write(pa_stream *s, size_t w, void *u) { (void)u; if (w >= 4) pa_stream_write(s, zero, w > sizeof zero ? sizeof zero : w - w % 4, NULL, 0, PA_SEEK_RELATIVE); }
static void on_start(pa_stream *s, void *u) { (void)s; (void)u; start++; }
int main(int argc, char **argv) {
  int n = argc > 1 ? atoi(argv[1]) : 32;
  ml = pa_mainloop_new();
  pa_context *c = pa_context_new(pa_mainloop_get_api(ml), "many");
  pa_context_connect(c, NULL, 0, NULL);
  while (pa_context_get_state(c) != PA_CONTEXT_READY) if (pa_mainloop_iterate(ml, 1, NULL) < 0) return 1;
  static pa_stream *s[64];
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 2 };
  for (long i = 0; i < n; i++) {
    s[i] = pa_stream_new(c, "m", &spec, NULL);
    pa_stream_set_underflow_callback(s[i], on_under, (void *)i);
    pa_stream_set_started_callback(s[i], on_start, NULL);
    pa_stream_set_write_callback(s[i], on_write, NULL);
    pa_stream_connect_playback(s[i], NULL, NULL, PA_STREAM_START_CORKED, NULL, NULL);
    while (pa_stream_get_state(s[i]) == PA_STREAM_CREATING) pa_mainloop_iterate(ml, 1, NULL);
  }
  t0 = now();
  for (int i = 0; i < n; i++) pa_operation_unref(pa_stream_cork(s[i], 0, NULL, NULL));
  // Fed as the library asks, from the loop's own callbacks, which is how a program does it.
  while (now() - t0 < 5) {
    pa_mainloop_prepare(ml, 5000);
    pa_mainloop_poll(ml);
    pa_mainloop_dispatch(ml);
  }
  check("many.all_started", start >= n, "%d of %d", start, n);
  check("many.no_underrun", under == 0, "%d underflows, %d starts", under, start);
  printf("# done\n");
  return 0;
}
