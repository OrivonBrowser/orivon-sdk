// Records from the microphone, one segment a format, while a tone of 440 Hz left and 660 Hz right is played into it
// (the machine's default source is its sink's monitor). Says for each what came: pitch, level and time it took.
#include <pulse/pulseaudio.h>
#include <pulse/simple.h>
#include <pulse/error.h>
#include <math.h>
#include <stdint.h>
#include "common.h"

static double decode(const uint8_t *p, int format) {
  switch (format) {
  case PA_SAMPLE_U8: return (p[0] - 128) / 128.0;
  case PA_SAMPLE_S16LE: return (int16_t)(p[0] | p[1] << 8) / 32768.0;
  case PA_SAMPLE_S16BE: return (int16_t)(p[1] | p[0] << 8) / 32768.0;
  case PA_SAMPLE_FLOAT32LE: { float f; memcpy(&f, p, 4); return f; }
  case PA_SAMPLE_FLOAT32BE: { uint32_t u; memcpy(&u, p, 4); u = __builtin_bswap32(u); float f; memcpy(&f, &u, 4); return f; }
  case PA_SAMPLE_S32LE: { int32_t v; memcpy(&v, p, 4); return v / 2147483648.0; }
  case PA_SAMPLE_S24LE: { int32_t v = (int32_t)((uint32_t)(p[0] | p[1] << 8 | p[2] << 16) << 8); return v / 2147483648.0; }
  case PA_SAMPLE_S24_32LE: { uint32_t u; memcpy(&u, p, 4); return (int32_t)(u << 8) / 2147483648.0; }
  default: return 0;
  }
}

static int one(int format, int rate, int channels) {
  pa_sample_spec spec = { format, rate, channels };
  int err = 0;
  pa_buffer_attr attr = { (uint32_t)-1, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1, (uint32_t)pa_usec_to_bytes(50000, &spec) };
  double t0 = now();
  pa_simple *s = pa_simple_new(NULL, "mic", PA_STREAM_RECORD, NULL, "r", &spec, NULL, &attr, &err);
  char id[64];
  snprintf(id, sizeof id, "record.f%d_r%d_c%d", format, rate, channels);
  if (!s) { check(id, 0, "open: %s", pa_strerror(err)); return err; }
  size_t width = pa_sample_size(&spec), frames = rate / 2 + rate / 5;
  uint8_t *buf = malloc(frames * width * channels);
  size_t got = 0;
  double first = 0;
  while (got < frames) {
    size_t n = frames - got > rate / 50 ? rate / 50 : frames - got;
    if (pa_simple_read(s, buf + got * width * channels, n * width * channels, &err) < 0) { check(id, 0, "read: %s", pa_strerror(err)); pa_simple_free(s); free(buf); return err; }
    if (!first) first = now() - t0;
    got += n;
  }
  double took = now() - t0;
  pa_usec_t lat = pa_simple_get_latency(s, &err);
  pa_simple_free(s);
  char line[256] = "";
  int good = 1;
  for (int c = 0; c < channels && c < 2; c++) {
    size_t skip = rate / 5;  // the source's first fragments
    int crossings = 0; double sum = 0, prev = 0;
    for (size_t f = skip; f < frames; f++) {
      double x = decode(buf + (f * channels + c) * width, format);
      sum += x * x;
      if (f > skip && prev < 0 && x >= 0) crossings++;
      prev = x;
    }
    size_t zeros = 0, longest = 0, at = 0;
    for (size_t f = skip; f < frames; f++) {
      if (decode(buf + (f * channels + c) * width, format) == 0) { if (++zeros > longest) { longest = zeros; at = f - zeros; } } else zeros = 0;
    }
    if (longest > (size_t)rate / 500) snprintf(line + strlen(line), sizeof line - strlen(line), "gap %.1fms at %.3f ", longest * 1000.0 / rate, (double)at / rate);
    double seconds = (double)(frames - skip) / rate, hz = crossings / seconds, rms = sqrt(sum / (frames - skip));
    double want = channels != 2 ? -1 : c ? 660 : 440;
    if (rms < 0.05 || (want > 0 && fabs(hz - want) > 12)) good = 0;
    snprintf(line + strlen(line), sizeof line - strlen(line), "ch%d %.0fHz rms %.3f ", c, hz, rms);
  }
  check(id, good && took > 0.55, "%s took %.2f", line, took);
  printf("# %s %stook %.2f first %.2f latency %llu\n", id, line, took, first, (unsigned long long)lat);
  free(buf);
  return 0;
}

int main(int argc, char **argv) {
  int mode = argc > 1 ? atoi(argv[1]) : 0;
  if (mode == 1) {  // refused: asked again after the pause
    int e1 = one(PA_SAMPLE_S16LE, 48000, 2);
    check("record.refused_is_said", e1 != 0, "opened and read");
    int e2 = one(PA_SAMPLE_S16LE, 48000, 2);
    printf("# at once again: %s\n", e2 ? pa_strerror(e2) : "recorded");
    sleep(6);
    int e3 = one(PA_SAMPLE_S16LE, 48000, 2);
    printf("# after six seconds: %s\n", e3 ? pa_strerror(e3) : "recorded");
    printf("# done\n");
    return 0;
  }
  static const int formats[] = { PA_SAMPLE_S16LE, PA_SAMPLE_U8, PA_SAMPLE_S16BE, PA_SAMPLE_FLOAT32LE, PA_SAMPLE_FLOAT32BE, PA_SAMPLE_S32LE, PA_SAMPLE_S24LE, PA_SAMPLE_S24_32LE };
  for (int i = 0; i < 8; i++) one(formats[i], 48000, 2);
  static const int rates[] = { 8000, 16000, 44100, 96000, 192000 };
  for (int i = 0; i < 5; i++) one(PA_SAMPLE_S16LE, rates[i], 2);
  one(PA_SAMPLE_S16LE, 48000, 1);
  one(PA_SAMPLE_S16LE, 48000, 6);
  printf("# done\n");
  return 0;
}
