// The largest stream a program can ask for (192 kHz, 8 channels, float: 6 MB/s) played for five seconds without a gap.
#include <pulse/pulseaudio.h>
#include "common.h"
static int under;
static void on_under(pa_stream *s, void *u) { (void)s; (void)u; under++; }
int main(int argc, char **argv) {
  pa_sample_spec spec = { PA_SAMPLE_FLOAT32LE, argc > 1 ? (uint32_t)atoi(argv[1]) : 192000, argc > 2 ? (uint8_t)atoi(argv[2]) : 8 };
  pa_mainloop *ml = pa_mainloop_new();
  pa_context *c = pa_context_new(pa_mainloop_get_api(ml), "tput");
  pa_context_connect(c, NULL, 0, NULL);
  while (pa_context_get_state(c) != PA_CONTEXT_READY) if (pa_mainloop_iterate(ml, 1, NULL) < 0) return 1;
  pa_channel_map map;
  pa_channel_map_init_extend(&map, spec.channels, PA_CHANNEL_MAP_DEFAULT);
  pa_stream *s = pa_stream_new(c, "t", &spec, &map);
  if (!s) { check("tput.stream", 0, "no stream"); return 1; }
  pa_stream_set_underflow_callback(s, on_under, NULL);
  pa_stream_connect_playback(s, NULL, NULL, 0, NULL, NULL);
  while (pa_stream_get_state(s) == PA_STREAM_CREATING) pa_mainloop_iterate(ml, 1, NULL);
  static char zero[1 << 22];
  double t0 = now();
  long wrote = 0, late = 0;
  double mid = 0;
  size_t frame = pa_frame_size(&spec);
  while (now() - t0 < 5) {
    size_t w = pa_stream_writable_size(s);
    if (w != (size_t)-1 && w >= frame) {
      if (w > sizeof zero) w = sizeof zero;
      w -= w % frame;
      pa_stream_write(s, zero, w, NULL, 0, PA_SEEK_RELATIVE);
      wrote += w;
    }
    if (!mid && now() - t0 >= 2) mid = now(), late = wrote;
    pa_mainloop_iterate(ml, 0, NULL);
    usleep(2000);
  }
  double took = now() - t0;
  printf("# wrote %.2f MB/s, needs %.2f\n", wrote / took / 1e6, pa_bytes_per_second(&spec) / 1e6);
  check("tput.no_underrun", under == 0, "%d underflows", under);
  double rate = (wrote - late) / (now() - mid);   // from the third second, past the start of the device
  check("tput.keeps_up", rate > 0.95 * pa_bytes_per_second(&spec), "%.2f MB/s after the first two seconds", rate / 1e6);
  printf("# done\n");
  return 0;
}
