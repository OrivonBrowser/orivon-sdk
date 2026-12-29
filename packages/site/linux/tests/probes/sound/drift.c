// Plays a tone for argv[1] seconds and says, every ten seconds, how far pa_stream_get_time is from the clock, the latency
// and the underruns. With argv[2] "busy" a thread keeps a core at work for a part of each second.
#include <pulse/pulseaudio.h>
#include <math.h>
#include <pthread.h>
#include "common.h"

static int underflows, started;
static void on_under(pa_stream *s, void *u) { (void)s; (void)u; underflows++; }
static void on_start(pa_stream *s, void *u) { (void)s; (void)u; started++; }

static volatile int stop;
static void *hog(void *u) {
  (void)u;
  volatile double x = 1;
  while (!stop) { double e = now() + 0.7; while (now() < e) x *= 1.0000001; usleep(100000); }
  return NULL;
}

int main(int argc, char **argv) {
  double length = argc > 1 ? atof(argv[1]) : 60;
  pa_mainloop *ml = pa_mainloop_new();
  pa_context *ctx = pa_context_new(pa_mainloop_get_api(ml), "drift");
  pa_context_connect(ctx, NULL, 0, NULL);
  while (pa_context_get_state(ctx) != PA_CONTEXT_READY) {
    if (!PA_CONTEXT_IS_GOOD(pa_context_get_state(ctx)) || pa_mainloop_iterate(ml, 1, NULL) < 0) { check("drift.connect", 0, "%s", pa_strerror(pa_context_errno(ctx))); return 1; }
  }
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 44100, 2 };
  pa_stream *s = pa_stream_new(ctx, "drift", &spec, NULL);
  pa_stream_set_underflow_callback(s, on_under, NULL);
  pa_stream_set_started_callback(s, on_start, NULL);
  pa_buffer_attr attr = { (uint32_t)-1, pa_usec_to_bytes(argc > 3 ? atoi(argv[3]) * 1000 : 200000, &spec), (uint32_t)-1, (uint32_t)-1, (uint32_t)-1 };
  pa_stream_connect_playback(s, NULL, &attr, PA_STREAM_ADJUST_LATENCY | PA_STREAM_INTERPOLATE_TIMING | PA_STREAM_AUTO_TIMING_UPDATE, NULL, NULL);
  while (pa_stream_get_state(s) == PA_STREAM_CREATING) pa_mainloop_iterate(ml, 1, NULL);
  pthread_t t;
  int busy = argc > 2 && !strcmp(argv[2], "busy");
  if (busy) pthread_create(&t, NULL, hog, NULL);
  static short buf[44100];
  long phase = 0;
  double begin = now(), next = begin + 10, t0 = 0, first = 0, last_time = 0, worst_back = 0;
  int k = 0;
  while (now() - begin < length) {
    size_t w = pa_stream_writable_size(s);
    if (w != (size_t)-1 && w >= 4) {
      if (w > sizeof buf) w = sizeof buf;
      w -= w % 4;
      for (size_t i = 0; i < w / 4; i++, phase++) buf[2 * i] = buf[2 * i + 1] = (short)(3000 * sin(2 * M_PI * 440 * phase / 44100.0));
      pa_stream_write(s, buf, w, NULL, 0, PA_SEEK_RELATIVE);
    }
    pa_usec_t at = 0;
    if (pa_stream_get_time(s, &at) == 0) {
      if (at / 1e6 < last_time - 0.001 && last_time - at / 1e6 > worst_back) worst_back = last_time - at / 1e6;
      last_time = at / 1e6;
      // The first five seconds are the start: the sound clock's rate is measured after them.
      if (!t0 && now() - begin > 5) { t0 = now(); first = at / 1e6; }
    }
    if (now() >= next) {
      pa_usec_t lat = 0; int neg = 0;
      pa_stream_get_latency(s, &lat, &neg);
      double drift = t0 ? (last_time - first) - (now() - t0) : 0;
      printf("# t %.0f time %.3f drift %.3f latency %llu underflows %d starts %d\n", now() - begin, last_time, drift, (unsigned long long)lat, underflows, started);
      fflush(stdout);
      next += 10;
      k++;
    }
    while (pa_mainloop_iterate(ml, 0, NULL) > 0);
    usleep(5000);
  }
  double span = now() - t0, drift = (last_time - first) - span;
  check("drift.clock", t0 && fabs(drift) < 0.002 * span + 0.1, "%.3f s over %.0f s", drift, span);
  check("drift.time_never_goes_back", worst_back < 0.05, "%.3f s back", worst_back);
  check("drift.underflows", busy || underflows == 0, "%d", underflows);
  printf("# final underflows %d starts %d drift %.3f of %.0f\n# done\n", underflows, started, drift, span);
  stop = 1;
  return 0;
}
