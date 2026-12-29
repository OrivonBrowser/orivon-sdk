// long <seconds>: plays silence with 100 ms of latency, as a video player does, and says at the end how far the playback
// time the client is told has drifted from the clock, and how often the stream ran dry.
#include <pulse/pulseaudio.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static int ready, underruns;
static short quiet[44100];

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec / 1e9;
}
static void state(pa_stream *s, void *u) { if (pa_stream_get_state(s) == PA_STREAM_READY) ready = 1; }
static void under(pa_stream *s, void *u) { underruns++; fprintf(stderr, "underrun at %.1f\n", now()); }
static void write_cb(pa_stream *s, size_t n, void *u) {
  while (n > 0) {
    size_t part = n < sizeof quiet ? n : sizeof quiet;
    pa_stream_write(s, quiet, part, NULL, 0, PA_SEEK_RELATIVE);
    n -= part;
  }
}

int main(int argc, char **argv) {
  double seconds = argc > 1 ? atof(argv[1]) : 60;
  pa_mainloop *m = pa_mainloop_new();
  pa_context *c = pa_context_new(pa_mainloop_get_api(m), "long");
  pa_context_connect(c, NULL, 0, NULL);
  while (pa_context_get_state(c) != PA_CONTEXT_READY) {
    if (!PA_CONTEXT_IS_GOOD(pa_context_get_state(c)) || pa_mainloop_iterate(m, 1, NULL) < 0) return 1;
  }
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 44100, 2 };
  pa_stream *s = pa_stream_new(c, "long", &spec, NULL);
  pa_buffer_attr a = { (uint32_t)-1, 17640, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1 };
  pa_stream_set_state_callback(s, state, NULL);
  pa_stream_set_underflow_callback(s, under, NULL);
  pa_stream_set_write_callback(s, write_cb, NULL);
  pa_stream_connect_playback(s, NULL, &a, PA_STREAM_ADJUST_LATENCY | PA_STREAM_AUTO_TIMING_UPDATE | PA_STREAM_INTERPOLATE_TIMING, NULL, NULL);
  while (!ready) if (pa_mainloop_iterate(m, 1, NULL) < 0) return 1;
  double start = 0;
  pa_usec_t first = 0, at = 0;
  while (start == 0 || now() - start < seconds) {
    if (pa_mainloop_iterate(m, 1, NULL) < 0) return 1;
    pa_usec_t t;
    if (pa_stream_get_time(s, &t) != 0 || t < 2000000) continue;
    at = t;
    if (start == 0) { start = now(); first = t; }
  }
  double wall = now() - start;
  printf("over %.0f s: the stream's time moved %.3f s, the clock %.3f s, difference %.0f ms; %d underruns\n",
         seconds, (at - first) / 1e6, wall, ((at - first) / 1e6 - wall) * 1000, underruns);
  return 0;
}
