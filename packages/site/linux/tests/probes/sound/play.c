// Plays one segment a line of its plan ("format rate channels [swapped]"), a tone of its own on every channel, with silence
// between. What comes out of the speakers is judged by judge.py.
#include <pulse/simple.h>
#include <pulse/error.h>
#include <pulse/pulseaudio.h>
#include <math.h>
#include <stdint.h>
#include "common.h"

#define LEVEL 0.25

static void put(uint8_t *p, int format, double x) {
  int32_t v;
  switch (format) {
  case PA_SAMPLE_U8: p[0] = (uint8_t)(128 + lrint(x * 127)); return;
  case PA_SAMPLE_ALAW: case PA_SAMPLE_ULAW: {
    // The G.711 encoders, from a 16-bit value.
    int s = (int)lrint(x * 32767), sign, seg, m;
    if (format == PA_SAMPLE_ULAW) {
      sign = s < 0; if (sign) s = -s; if (s > 32635) s = 32635; s += 0x84;
      for (seg = 7; seg > 0 && !(s & (0x80 << seg)); seg--);
      m = (s >> (seg + 3)) & 15; p[0] = (uint8_t)~((sign << 7) | (seg << 4) | m);
    } else {
      sign = s >= 0; if (s < 0) s = -s - 1; if (s > 32767) s = 32767;
      if (s >= 256) { for (seg = 7; seg > 0 && !(s & (0x80 << seg)); seg--); m = (s >> (seg + 3)) & 15; v = (seg << 4) | m; }
      else v = s >> 4;
      p[0] = (uint8_t)((v | (sign << 7)) ^ 0x55);
    }
    return;
  }
  case PA_SAMPLE_S16LE: v = lrint(x * 32767); p[0] = v; p[1] = v >> 8; return;
  case PA_SAMPLE_S16BE: v = lrint(x * 32767); p[0] = v >> 8; p[1] = v; return;
  case PA_SAMPLE_FLOAT32LE: case PA_SAMPLE_FLOAT32BE: {
    float f = (float)x; uint32_t u; memcpy(&u, &f, 4);
    if (format == PA_SAMPLE_FLOAT32BE) u = __builtin_bswap32(u);
    memcpy(p, &u, 4); return;
  }
  case PA_SAMPLE_S32LE: case PA_SAMPLE_S32BE: {
    uint32_t u = (uint32_t)(int32_t)llrint(x * 2147483647.0);
    if (format == PA_SAMPLE_S32BE) u = __builtin_bswap32(u);
    memcpy(p, &u, 4); return;
  }
  case PA_SAMPLE_S24LE: v = lrint(x * 8388607); p[0] = v; p[1] = v >> 8; p[2] = v >> 16; return;
  case PA_SAMPLE_S24BE: v = lrint(x * 8388607); p[0] = v >> 16; p[1] = v >> 8; p[2] = v; return;
  case PA_SAMPLE_S24_32LE: v = lrint(x * 8388607); p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = 0; return;
  case PA_SAMPLE_S24_32BE: v = lrint(x * 8388607); p[0] = 0; p[1] = v >> 16; p[2] = v >> 8; p[3] = v; return;
  }
}

int main(int argc, char **argv) {
  FILE *plan = fopen(argc > 1 ? argv[1] : "plan.txt", "r");
  if (!plan) { check("play.plan", 0, "no plan"); return 1; }
  double seconds = argc > 2 ? atof(argv[2]) : 0.4;
  // Time for the press that lets a page be heard.
  if (argc > 3) usleep((useconds_t)(atof(argv[3]) * 1e6));
  int format, rate, ch, swapped, n = 0;
  char line[64];
  while (fgets(line, sizeof line, plan)) {
    swapped = 0;
    if (sscanf(line, "%d %d %d %d", &format, &rate, &ch, &swapped) < 3) continue;
    pa_sample_spec spec = { format, rate, ch };
    pa_channel_map map;
    pa_channel_map_init_extend(&map, ch, PA_CHANNEL_MAP_DEFAULT);
    if (swapped && ch == 2) { map.map[0] = PA_CHANNEL_POSITION_FRONT_RIGHT; map.map[1] = PA_CHANNEL_POSITION_FRONT_LEFT; }
    int err = 0;
    pa_simple *s = pa_simple_new(NULL, "play", PA_STREAM_PLAYBACK, NULL, "tone", &spec, &map, NULL, &err);
    if (!s) { printf("not ok play.seg%d %s\n", n++, pa_strerror(err)); continue; }
    size_t width = pa_sample_size(&spec), frames = (size_t)(rate * seconds);
    uint8_t *buf = malloc(frames * width * ch);
    for (size_t f = 0; f < frames; f++) {
      double fade = f < rate / 200 ? (double)f / (rate / 200) : f > frames - rate / 200 ? (double)(frames - f) / (rate / 200) : 1;
      for (int c = 0; c < ch; c++) put(buf + (f * ch + c) * width, format, LEVEL * fade * sin(2 * M_PI * (400 + 250 * c) * f / rate));
    }
    double t0 = now();
    int bad = pa_simple_write(s, buf, frames * width * ch, &err) < 0 || pa_simple_drain(s, &err) < 0;
    printf("%s play.seg%d format %d rate %d ch %d%s took %.2f %s\n", bad ? "not ok" : "ok", n++, format, rate, ch, swapped ? " swapped" : "", now() - t0, bad ? pa_strerror(err) : "");
    fflush(stdout);
    free(buf);
    pa_simple_free(s);
    usleep(300000);
  }
  printf("# done\n");
  return 0;
}
