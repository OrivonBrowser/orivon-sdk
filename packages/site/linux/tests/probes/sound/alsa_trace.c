// What alsa-lib's calls answer on the "default" device: one line a call, "k <function> <case> = <answer>". Run on Linux
// and in a tab; diff_trace.py compares the two, so no expectation is written by hand. Times and positions that move are
// printed as classes (yes/no), never as numbers.
#include <alsa/asoundlib.h>
#include <poll.h>
#include <errno.h>
#include <unistd.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define K(fn, c, fmt, ...) do { printf("k %s %s = " fmt "\n", fn, c, ##__VA_ARGS__); fflush(stdout); } while (0)
static const char *E(long r) { static char b[8][64]; static int i; i = (i + 1) & 7; if (r >= 0) snprintf(b[i], 64, "ok"); else snprintf(b[i], 64, "%s", snd_strerror(r)); return b[i]; }
static short buf[1 << 20];
// A call's number, an errno as its name: the two systems number them differently.
static const char *N(long r) { static char b[8][24]; static int i; i = (i + 1) & 7; if (r == -EINVAL) return "EINVAL"; if (r == -EIO) return "EIO"; snprintf(b[i], 24, "%ld", r); return b[i]; }
static const char *S(snd_pcm_t *p) { return snd_pcm_state_name(snd_pcm_state(p)); }

static void names(void) {
  for (int i = -1; i <= SND_PCM_FORMAT_LAST; i++) {
    char c[16]; snprintf(c, 16, "%d", i);
    const char *n = snd_pcm_format_name(i);
    K("snd_pcm_format_name", c, "%s", n ? n : "null");
    if (!n) continue;
    K("snd_pcm_format_description", c, "%s", snd_pcm_format_description(i));
    K("snd_pcm_format_value", c, "%d", snd_pcm_format_value(n));
    K("snd_pcm_format_signed", c, "%s %s %d", N(snd_pcm_format_signed(i)), N(snd_pcm_format_unsigned(i)), snd_pcm_format_linear(i));
    K("snd_pcm_format_float", c, "%d", snd_pcm_format_float(i));
    K("snd_pcm_format_little_endian", c, "%s %s %s", N(snd_pcm_format_little_endian(i)), N(snd_pcm_format_big_endian(i)), N(snd_pcm_format_cpu_endian(i)));
    K("snd_pcm_format_width", c, "%s %s %ld", N(snd_pcm_format_width(i)), N(snd_pcm_format_physical_width(i)), snd_pcm_format_physical_width(i) > 0 ? (long)snd_pcm_format_size(i, 100) : -1L);
    int pw = snd_pcm_format_physical_width(i);
    if (pw > 0 && pw <= 64) K("snd_pcm_format_silence_64", c, "%llx", (unsigned long long)snd_pcm_format_silence_64(i));
    if (pw > 0 && pw <= 32) K("snd_pcm_format_silence_32", c, "%x", snd_pcm_format_silence_32(i));
    if (pw > 0 && pw <= 16) K("snd_pcm_format_silence_16", c, "%x", snd_pcm_format_silence_16(i));
    if (pw > 0 && pw <= 8) K("snd_pcm_format_silence", c, "%x", snd_pcm_format_silence(i));
    if (pw > 0) {
    unsigned char m[64]; memset(m, 0x55, 64);
    int r = snd_pcm_format_set_silence(i, m, 8);
    K("snd_pcm_format_set_silence", c, "%s %02x%02x%02x%02x %02x%02x%02x%02x", E(r), m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7]);
    }
  }
  for (int w = 8; w <= 32; w += 8) for (int pw = w; pw <= 32; pw += 8) for (int u = 0; u < 2; u++) for (int be = 0; be < 2; be++) {
    char c[32]; snprintf(c, 32, "%d/%d u%d be%d", w, pw, u, be);
    K("snd_pcm_build_linear_format", c, "%d", snd_pcm_build_linear_format(w, pw, u, be));
  }
  for (int i = 0; i <= SND_PCM_ACCESS_LAST; i++) K("snd_pcm_access_name", "n", "%d %s", i, snd_pcm_access_name(i));
  for (int i = 0; i <= SND_PCM_STATE_LAST; i++) K("snd_pcm_state_name", "n", "%d %s", i, snd_pcm_state_name(i));
  for (int i = 0; i <= 1; i++) K("snd_pcm_stream_name", "n", "%s", snd_pcm_stream_name(i));
  for (int i = 0; i <= SND_PCM_SUBFORMAT_LAST; i++) K("snd_pcm_subformat_name", "n", "%s / %s %d", snd_pcm_subformat_name(i), snd_pcm_subformat_description(i), snd_pcm_subformat_value(snd_pcm_subformat_name(i)));
  for (int i = 0; i <= SND_PCM_START_LAST; i++) K("snd_pcm_start_mode_name", "n", "%s", snd_pcm_start_mode_name(i));
  for (int i = 0; i <= SND_PCM_XRUN_LAST; i++) K("snd_pcm_xrun_mode_name", "n", "%s", snd_pcm_xrun_mode_name(i));
  for (int i = 0; i <= SND_PCM_TSTAMP_LAST; i++) K("snd_pcm_tstamp_mode_name", "n", "%s", snd_pcm_tstamp_mode_name(i));
  for (int i = 0; i <= SND_PCM_TYPE_LAST; i++) K("snd_pcm_type_name", "n", "%d %s", i, snd_pcm_type_name(i) ? snd_pcm_type_name(i) : "null");
  for (int i = 0; i <= SND_CHMAP_LAST; i++) K("snd_pcm_chmap_name", "n", "%s / %s %d", snd_pcm_chmap_name(i), snd_pcm_chmap_long_name(i), snd_pcm_chmap_from_string(snd_pcm_chmap_name(i)));
  for (int i = 0; i < 4; i++) K("snd_pcm_chmap_type_name", "n", "%s", snd_pcm_chmap_type_name(i));
  snd_pcm_chmap_t *m = snd_pcm_chmap_parse_string("FL FR RL RR FC LFE");
  K("snd_pcm_chmap_parse_string", "6", "%s %u", m ? "ok" : "null", m ? m->channels : 0);
  if (m) { char t[128] = ""; int n = snd_pcm_chmap_print(m, sizeof t, t); K("snd_pcm_chmap_print", "6", "%d %s", n, t); free(m); }
}

static void sizes(snd_pcm_t *p, snd_pcm_hw_params_t *hw, const char *c) {
  unsigned a = 0, b = 0; int d = 0; snd_pcm_uframes_t x = 0, y = 0;
#define MM(fn, T, v1, v2, f1, f2) do { int r1 = f1, r2 = f2; K(fn, c, "%s %lu %lu", E(r1 < 0 ? r1 : r2), (unsigned long)v1, (unsigned long)v2); } while (0)
  MM("snd_pcm_hw_params_get_channels_min", unsigned, a, b, snd_pcm_hw_params_get_channels_min(hw, &a), snd_pcm_hw_params_get_channels_max(hw, &b));
  MM("snd_pcm_hw_params_get_rate_min", unsigned, a, b, snd_pcm_hw_params_get_rate_min(hw, &a, &d), snd_pcm_hw_params_get_rate_max(hw, &b, &d));
  MM("snd_pcm_hw_params_get_period_size_min", ul, x, y, snd_pcm_hw_params_get_period_size_min(hw, &x, &d), snd_pcm_hw_params_get_period_size_max(hw, &y, &d));
  MM("snd_pcm_hw_params_get_buffer_size_min", ul, x, y, snd_pcm_hw_params_get_buffer_size_min(hw, &x), snd_pcm_hw_params_get_buffer_size_max(hw, &y));
  MM("snd_pcm_hw_params_get_periods_min", unsigned, a, b, snd_pcm_hw_params_get_periods_min(hw, &a, &d), snd_pcm_hw_params_get_periods_max(hw, &b, &d));
  MM("snd_pcm_hw_params_get_buffer_time_min", unsigned, a, b, snd_pcm_hw_params_get_buffer_time_min(hw, &a, &d), snd_pcm_hw_params_get_buffer_time_max(hw, &b, &d));
  MM("snd_pcm_hw_params_get_period_time_min", unsigned, a, b, snd_pcm_hw_params_get_period_time_min(hw, &a, &d), snd_pcm_hw_params_get_period_time_max(hw, &b, &d));
  MM("snd_pcm_hw_params_get_tick_time_min", unsigned, a, b, snd_pcm_hw_params_get_tick_time_min(hw, &a, &d), snd_pcm_hw_params_get_tick_time_max(hw, &b, &d));
}

static snd_pcm_t *open_dev(int stream, int mode) {
  snd_pcm_t *p = 0; int r = snd_pcm_open(&p, "default", stream, mode);
  if (r < 0) { K("snd_pcm_open", "fail", "%s", E(r)); exit(1); }
  return p;
}

static void params(int stream) {
  const char *s = stream ? "capture" : "playback";
  snd_pcm_t *p = open_dev(stream, 0);
  K("snd_pcm_type", s, "%s", snd_pcm_type_name(snd_pcm_type(p)));
  K("snd_pcm_state", "open", "%s", S(p));
  snd_pcm_hw_params_t *hw, *hw2; snd_pcm_hw_params_malloc(&hw); snd_pcm_hw_params_malloc(&hw2);
  K("snd_pcm_hw_params_sizeof", s, "%s", snd_pcm_hw_params_sizeof() > 0 ? "yes" : "no");
  K("snd_pcm_hw_params_any", s, "%s", E(snd_pcm_hw_params_any(p, hw)));
  sizes(p, hw, s);
  for (int f = 0; f <= SND_PCM_FORMAT_LAST; f++) if (snd_pcm_format_name(f)) K("snd_pcm_hw_params_test_format", s, "%s %s", snd_pcm_format_name(f), E(snd_pcm_hw_params_test_format(p, hw, f)));
  for (int a = 0; a <= SND_PCM_ACCESS_LAST; a++) K("snd_pcm_hw_params_test_access", s, "%d %s", a, E(snd_pcm_hw_params_test_access(p, hw, a)));
  static const unsigned rates[] = { 1, 7999, 8000, 11025, 44100, 48000, 96000, 192000, 384000, 768000, 800000 };
  for (size_t i = 0; i < sizeof rates / sizeof *rates; i++) K("snd_pcm_hw_params_test_rate", s, "%u %s", rates[i], E(snd_pcm_hw_params_test_rate(p, hw, rates[i], 0)));
  for (unsigned ch = 0; ch <= 40; ch += (ch < 10 ? 1 : 11)) K("snd_pcm_hw_params_test_channels", s, "%u %s", ch, E(snd_pcm_hw_params_test_channels(p, hw, ch)));
  K("snd_pcm_hw_params_test_subformat", s, "%s", E(snd_pcm_hw_params_test_subformat(p, hw, SND_PCM_SUBFORMAT_STD)));
  K("snd_pcm_hw_params_test_periods", s, "%s", E(snd_pcm_hw_params_test_periods(p, hw, 4, 0)));
  K("snd_pcm_hw_params_test_period_size", s, "%s", E(snd_pcm_hw_params_test_period_size(p, hw, 1024, 0)));
  K("snd_pcm_hw_params_test_buffer_size", s, "%s", E(snd_pcm_hw_params_test_buffer_size(p, hw, 4096)));
  K("snd_pcm_hw_params_test_buffer_time", s, "%s", E(snd_pcm_hw_params_test_buffer_time(p, hw, 100000, 0)));
  K("snd_pcm_hw_params_test_period_time", s, "%s", E(snd_pcm_hw_params_test_period_time(p, hw, 10000, 0)));
  K("snd_pcm_hw_params_test_tick_time", s, "%s", E(snd_pcm_hw_params_test_tick_time(p, hw, 1000, 0)));
  snd_pcm_hw_params_copy(hw2, hw);
  unsigned u = 0; int d = 0; snd_pcm_uframes_t x = 0; snd_pcm_format_t fm; snd_pcm_access_t ac;
  // first, last, min, max, minmax and near, each on a copy of the whole space
#define FRESH snd_pcm_hw_params_copy(hw2, hw)
#define V(fn, call, fmt, ...) do { FRESH; int r = call; K(fn, s, "%s " fmt, E(r), ##__VA_ARGS__); } while (0)
  V("snd_pcm_hw_params_set_access_first", snd_pcm_hw_params_set_access_first(p, hw2, &ac), "%d", ac);
  V("snd_pcm_hw_params_set_access_last", snd_pcm_hw_params_set_access_last(p, hw2, &ac), "%d", ac);
  V("snd_pcm_hw_params_set_format_first", snd_pcm_hw_params_set_format_first(p, hw2, &fm), "%s", snd_pcm_format_name(fm));
  V("snd_pcm_hw_params_set_format_last", snd_pcm_hw_params_set_format_last(p, hw2, &fm), "%s", snd_pcm_format_name(fm));
  V("snd_pcm_hw_params_set_channels_first", snd_pcm_hw_params_set_channels_first(p, hw2, &u), "%u", u);
  V("snd_pcm_hw_params_set_channels_last", snd_pcm_hw_params_set_channels_last(p, hw2, &u), "%u", u);
  V("snd_pcm_hw_params_set_channels_near", (u = 100, snd_pcm_hw_params_set_channels_near(p, hw2, &u)), "%u", u);
  V("snd_pcm_hw_params_set_channels_min", (u = 2, snd_pcm_hw_params_set_channels_min(p, hw2, &u)), "%u", u);
  V("snd_pcm_hw_params_set_channels_max", (u = 2, snd_pcm_hw_params_set_channels_max(p, hw2, &u)), "%u", u);
  { unsigned lo = 2, hi = 6; V("snd_pcm_hw_params_set_channels_minmax", snd_pcm_hw_params_set_channels_minmax(p, hw2, &lo, &hi), "%u %u", lo, hi); }
  V("snd_pcm_hw_params_set_rate_first", snd_pcm_hw_params_set_rate_first(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_rate_last", snd_pcm_hw_params_set_rate_last(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_rate_min", (u = 44100, d = 0, snd_pcm_hw_params_set_rate_min(p, hw2, &u, &d)), "%u", u);
  V("snd_pcm_hw_params_set_rate_max", (u = 44100, d = 0, snd_pcm_hw_params_set_rate_max(p, hw2, &u, &d)), "%u", u);
  { unsigned lo = 8000, hi = 96000; V("snd_pcm_hw_params_set_rate_minmax", snd_pcm_hw_params_set_rate_minmax(p, hw2, &lo, 0, &hi, 0), "%u %u", lo, hi); }
  V("snd_pcm_hw_params_set_rate_resample", snd_pcm_hw_params_set_rate_resample(p, hw2, 0), "%s", "");
  V("snd_pcm_hw_params_get_rate_resample", snd_pcm_hw_params_get_rate_resample(p, hw2, &u), "%u", u);
  V("snd_pcm_hw_params_set_period_size_first", snd_pcm_hw_params_set_period_size_first(p, hw2, &x, &d), "%lu", x);
  V("snd_pcm_hw_params_set_period_size_last", snd_pcm_hw_params_set_period_size_last(p, hw2, &x, &d), "%lu", x);
  V("snd_pcm_hw_params_set_period_size_min", (x = 100, snd_pcm_hw_params_set_period_size_min(p, hw2, &x, &d)), "%lu", x);
  V("snd_pcm_hw_params_set_period_size_max", (x = 100, snd_pcm_hw_params_set_period_size_max(p, hw2, &x, &d)), "%lu", x);
  V("snd_pcm_hw_params_set_period_size_integer", snd_pcm_hw_params_set_period_size_integer(p, hw2), "%s", "");
  { snd_pcm_uframes_t lo = 100, hi = 5000; V("snd_pcm_hw_params_set_period_size_minmax", snd_pcm_hw_params_set_period_size_minmax(p, hw2, &lo, 0, &hi, 0), "%lu %lu", lo, hi); }
  V("snd_pcm_hw_params_set_period_size_near", (x = 1024, snd_pcm_hw_params_set_period_size_near(p, hw2, &x, &d)), "%lu", x);
  V("snd_pcm_hw_params_set_periods_first", snd_pcm_hw_params_set_periods_first(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_periods_last", snd_pcm_hw_params_set_periods_last(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_periods_min", (u = 3, snd_pcm_hw_params_set_periods_min(p, hw2, &u, &d)), "%u", u);
  V("snd_pcm_hw_params_set_periods_max", (u = 3, snd_pcm_hw_params_set_periods_max(p, hw2, &u, &d)), "%u", u);
  { unsigned lo = 2, hi = 8; V("snd_pcm_hw_params_set_periods_minmax", snd_pcm_hw_params_set_periods_minmax(p, hw2, &lo, 0, &hi, 0), "%u %u", lo, hi); }
  V("snd_pcm_hw_params_set_periods_integer", snd_pcm_hw_params_set_periods_integer(p, hw2), "%s", "");
  V("snd_pcm_hw_params_set_periods_near", (u = 4, snd_pcm_hw_params_set_periods_near(p, hw2, &u, &d)), "%u", u);
  V("snd_pcm_hw_params_set_buffer_size_first", snd_pcm_hw_params_set_buffer_size_first(p, hw2, &x), "%lu", x);
  V("snd_pcm_hw_params_set_buffer_size_last", snd_pcm_hw_params_set_buffer_size_last(p, hw2, &x), "%lu", x);
  V("snd_pcm_hw_params_set_buffer_size_min", (x = 5000, snd_pcm_hw_params_set_buffer_size_min(p, hw2, &x)), "%lu", x);
  V("snd_pcm_hw_params_set_buffer_size_max", (x = 5000, snd_pcm_hw_params_set_buffer_size_max(p, hw2, &x)), "%lu", x);
  { snd_pcm_uframes_t lo = 1000, hi = 50000; V("snd_pcm_hw_params_set_buffer_size_minmax", snd_pcm_hw_params_set_buffer_size_minmax(p, hw2, &lo, &hi), "%lu %lu", lo, hi); }
  V("snd_pcm_hw_params_set_buffer_size_near", (x = 4096, snd_pcm_hw_params_set_buffer_size_near(p, hw2, &x)), "%lu", x);
  V("snd_pcm_hw_params_set_buffer_time_first", snd_pcm_hw_params_set_buffer_time_first(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_buffer_time_last", snd_pcm_hw_params_set_buffer_time_last(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_buffer_time_min", (u = 50000, snd_pcm_hw_params_set_buffer_time_min(p, hw2, &u, &d)), "%u", u);
  V("snd_pcm_hw_params_set_buffer_time_max", (u = 50000, snd_pcm_hw_params_set_buffer_time_max(p, hw2, &u, &d)), "%u", u);
  { unsigned lo = 10000, hi = 500000; V("snd_pcm_hw_params_set_buffer_time_minmax", snd_pcm_hw_params_set_buffer_time_minmax(p, hw2, &lo, 0, &hi, 0), "%u %u", lo, hi); }
  V("snd_pcm_hw_params_set_period_time_first", snd_pcm_hw_params_set_period_time_first(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_period_time_last", snd_pcm_hw_params_set_period_time_last(p, hw2, &u, &d), "%u", u);
  V("snd_pcm_hw_params_set_period_time_min", (u = 10000, snd_pcm_hw_params_set_period_time_min(p, hw2, &u, &d)), "%u", u);
  V("snd_pcm_hw_params_set_period_time_max", (u = 10000, snd_pcm_hw_params_set_period_time_max(p, hw2, &u, &d)), "%u", u);
  { unsigned lo = 5000, hi = 50000; V("snd_pcm_hw_params_set_period_time_minmax", snd_pcm_hw_params_set_period_time_minmax(p, hw2, &lo, 0, &hi, 0), "%u %u", lo, hi); }
  V("snd_pcm_hw_params_set_tick_time_near", (u = 1000, snd_pcm_hw_params_set_tick_time_near(p, hw2, &u, &d)), "%u", u);
  V("snd_pcm_hw_params_set_period_wakeup", snd_pcm_hw_params_set_period_wakeup(p, hw2, 0), "%s", "");
  V("snd_pcm_hw_params_get_period_wakeup", snd_pcm_hw_params_get_period_wakeup(p, hw2, &u), "%u", u);
  V("snd_pcm_hw_params_set_export_buffer", snd_pcm_hw_params_set_export_buffer(p, hw2, 0), "%s", "");
  V("snd_pcm_hw_params_get_export_buffer", snd_pcm_hw_params_get_export_buffer(p, hw2, &u), "%u", u);
  V("snd_pcm_hw_params_set_drain_silence", snd_pcm_hw_params_set_drain_silence(p, hw2, 0), "%s", "");
  V("snd_pcm_hw_params_get_drain_silence", snd_pcm_hw_params_get_drain_silence(p, hw2, &u), "%u", u);
  V("snd_pcm_hw_params_set_subformat", snd_pcm_hw_params_set_subformat(p, hw2, SND_PCM_SUBFORMAT_STD), "%s", "");
  { snd_pcm_access_mask_t *am; snd_pcm_access_mask_alloca(&am); snd_pcm_access_mask_none(am); snd_pcm_access_mask_set(am, SND_PCM_ACCESS_RW_INTERLEAVED);
    V("snd_pcm_hw_params_set_access_mask", snd_pcm_hw_params_set_access_mask(p, hw2, am), "%d %d", snd_pcm_access_mask_test(am, 3), snd_pcm_access_mask_empty(am)); }
  { snd_pcm_format_mask_t *fk; snd_pcm_format_mask_alloca(&fk); FRESH; snd_pcm_hw_params_get_format_mask(hw2, fk); int n = 0; for (int f = 0; f <= SND_PCM_FORMAT_LAST; f++) n += snd_pcm_format_mask_test(fk, f);
    K("snd_pcm_hw_params_get_format_mask", s, "%d formats", n);
    snd_pcm_format_mask_none(fk); snd_pcm_format_mask_set(fk, SND_PCM_FORMAT_S32_LE); snd_pcm_format_mask_set(fk, SND_PCM_FORMAT_U8);
    V("snd_pcm_hw_params_set_format_mask", snd_pcm_hw_params_set_format_mask(p, hw2, fk), "%s", ""); }
  // what the chosen set says of the device
  FRESH;
  snd_pcm_hw_params_set_access(p, hw2, SND_PCM_ACCESS_RW_INTERLEAVED); snd_pcm_hw_params_set_format(p, hw2, SND_PCM_FORMAT_S16_LE);
  snd_pcm_hw_params_set_channels(p, hw2, 2); snd_pcm_hw_params_set_rate(p, hw2, 48000, 0);
  x = 1024; snd_pcm_hw_params_set_period_size_near(p, hw2, &x, &d); x = 8192; snd_pcm_hw_params_set_buffer_size_near(p, hw2, &x);
  K("snd_pcm_hw_params", s, "%s", E(snd_pcm_hw_params(p, hw2)));
  K("snd_pcm_state", "after hw_params", "%s", S(p));
  snd_pcm_hw_params_current(p, hw2);
#define G(fn, call, fmt, ...) do { int r = call; K(fn, s, "%s " fmt, E(r), ##__VA_ARGS__); } while (0)
  G("snd_pcm_hw_params_get_access", snd_pcm_hw_params_get_access(hw2, &ac), "%d", ac);
  G("snd_pcm_hw_params_get_format", snd_pcm_hw_params_get_format(hw2, &fm), "%s", snd_pcm_format_name(fm));
  snd_pcm_subformat_t sf; G("snd_pcm_hw_params_get_subformat", snd_pcm_hw_params_get_subformat(hw2, &sf), "%d", sf);
  G("snd_pcm_hw_params_get_channels", snd_pcm_hw_params_get_channels(hw2, &u), "%u", u);
  G("snd_pcm_hw_params_get_rate", snd_pcm_hw_params_get_rate(hw2, &u, &d), "%u %d", u, d);
  unsigned den; G("snd_pcm_hw_params_get_rate_numden", snd_pcm_hw_params_get_rate_numden(hw2, &u, &den), "%u/%u", u, den);
  G("snd_pcm_hw_params_get_period_size", snd_pcm_hw_params_get_period_size(hw2, &x, &d), "%lu", x);
  G("snd_pcm_hw_params_get_buffer_size", snd_pcm_hw_params_get_buffer_size(hw2, &x), "%lu", x);
  G("snd_pcm_hw_params_get_periods", snd_pcm_hw_params_get_periods(hw2, &u, &d), "%u", u);
  G("snd_pcm_hw_params_get_period_time", snd_pcm_hw_params_get_period_time(hw2, &u, &d), "%u", u);
  G("snd_pcm_hw_params_get_buffer_time", snd_pcm_hw_params_get_buffer_time(hw2, &u, &d), "%u", u);
  G("snd_pcm_hw_params_get_tick_time", snd_pcm_hw_params_get_tick_time(hw2, &u, &d), "%u", u);
  G("snd_pcm_hw_params_get_sbits", snd_pcm_hw_params_get_sbits(hw2) < 0 ? -EINVAL : 0, "%d", snd_pcm_hw_params_get_sbits(hw2));
  G("snd_pcm_hw_params_get_fifo_size", snd_pcm_hw_params_get_fifo_size(hw2) < 0 ? -EINVAL : 0, "%d", snd_pcm_hw_params_get_fifo_size(hw2));
  G("snd_pcm_hw_params_get_min_align", snd_pcm_hw_params_get_min_align(hw2, &x), "%lu", x);
#define B(fn) K(#fn, s, "%d", fn(hw2))
  B(snd_pcm_hw_params_can_mmap_sample_resolution); B(snd_pcm_hw_params_is_double); B(snd_pcm_hw_params_is_batch); B(snd_pcm_hw_params_is_block_transfer);
  B(snd_pcm_hw_params_is_monotonic); B(snd_pcm_hw_params_can_overrange); B(snd_pcm_hw_params_can_pause); B(snd_pcm_hw_params_can_resume);
  B(snd_pcm_hw_params_is_half_duplex); B(snd_pcm_hw_params_is_joint_duplex); B(snd_pcm_hw_params_can_sync_start); B(snd_pcm_hw_params_can_disable_period_wakeup);
  B(snd_pcm_hw_params_is_perfect_drain);
  K("snd_pcm_hw_params_supports_audio_wallclock_ts", s, "%d", snd_pcm_hw_params_supports_audio_wallclock_ts(hw2));
  K("snd_pcm_hw_params_supports_audio_ts_type", s, "%d %d", snd_pcm_hw_params_supports_audio_ts_type(hw2, 0), snd_pcm_hw_params_supports_audio_ts_type(hw2, 1));
  { snd_pcm_uframes_t a = 0, b = 0; G("snd_pcm_get_params", snd_pcm_get_params(p, &a, &b), "%lu %lu", a, b); }
  snd_pcm_sw_params_t *sw, *sw2; snd_pcm_sw_params_malloc(&sw); snd_pcm_sw_params_alloca(&sw2);
  K("snd_pcm_sw_params_current", s, "%s", E(snd_pcm_sw_params_current(p, sw)));
  snd_pcm_sw_params_copy(sw2, sw);
  int t = 0; snd_pcm_tstamp_type_t tt; snd_pcm_uframes_t v = 0;
#define SW(fn, call, fmt, ...) do { int r = call; K(fn, s, "%s " fmt, E(r), ##__VA_ARGS__); } while (0)
#define SWG(name, T) do { T z = 0; int r = snd_pcm_sw_params_get_##name(sw, &z); K("snd_pcm_sw_params_get_" #name, s, "%s %lu", E(r), (unsigned long)z); } while (0)
  SWG(avail_min, snd_pcm_uframes_t); SWG(start_threshold, snd_pcm_uframes_t); SWG(stop_threshold, snd_pcm_uframes_t);
  SWG(silence_threshold, snd_pcm_uframes_t); SWG(silence_size, snd_pcm_uframes_t); { snd_pcm_uframes_t z = 0; int r = snd_pcm_sw_params_get_boundary(sw, &z); K("snd_pcm_sw_params_get_boundary", s, "%s %s", E(r), z >= 1u << 29 ? "large" : "small"); }
  SWG(xfer_align, snd_pcm_uframes_t); SWG(sleep_min, unsigned);
  { int pe = 9; SW("snd_pcm_sw_params_get_period_event", snd_pcm_sw_params_get_period_event(sw, &pe), "%d", pe); }
  { snd_pcm_tstamp_t m; SW("snd_pcm_sw_params_get_tstamp_mode", snd_pcm_sw_params_get_tstamp_mode(sw, &m), "%d", m); }
  SW("snd_pcm_sw_params_get_tstamp_type", snd_pcm_sw_params_get_tstamp_type(sw, &tt), "%d", tt);
  K("snd_pcm_sw_params_get_start_mode", s, "%d", snd_pcm_sw_params_get_start_mode(sw));
  K("snd_pcm_sw_params_get_xrun_mode", s, "%d", snd_pcm_sw_params_get_xrun_mode(sw));
  SW("snd_pcm_sw_params_set_tstamp_mode", snd_pcm_sw_params_set_tstamp_mode(p, sw2, SND_PCM_TSTAMP_ENABLE), "%s", "");
  SW("snd_pcm_sw_params_set_tstamp_type", snd_pcm_sw_params_set_tstamp_type(p, sw2, SND_PCM_TSTAMP_TYPE_MONOTONIC), "%s", "");
  SW("snd_pcm_sw_params_set_sleep_min", snd_pcm_sw_params_set_sleep_min(p, sw2, 0), "%s", "");
  SW("snd_pcm_sw_params_set_xfer_align", snd_pcm_sw_params_set_xfer_align(p, sw2, 1), "%s", "");
  SW("snd_pcm_sw_params_set_silence_threshold", snd_pcm_sw_params_set_silence_threshold(p, sw2, 0), "%s", "");
  SW("snd_pcm_sw_params_set_silence_size", snd_pcm_sw_params_set_silence_size(p, sw2, 0), "%s", "");
  SW("snd_pcm_sw_params_set_period_event", snd_pcm_sw_params_set_period_event(p, sw2, 1), "%s", "");
  SW("snd_pcm_sw_params_set_stop_threshold", snd_pcm_sw_params_set_stop_threshold(p, sw2, 8192), "%s", "");
  SW("snd_pcm_sw_params_set_start_mode", snd_pcm_sw_params_set_start_mode(p, sw2, SND_PCM_START_DATA), "%d", snd_pcm_sw_params_get_start_mode(sw2));
  SW("snd_pcm_sw_params_set_xrun_mode", snd_pcm_sw_params_set_xrun_mode(p, sw2, SND_PCM_XRUN_STOP), "%d", snd_pcm_sw_params_get_xrun_mode(sw2));
  SW("snd_pcm_sw_params", snd_pcm_sw_params(p, sw2), "%s", "");
  { snd_output_t *o; snd_output_buffer_open(&o); char *m;
#define DUMP(fn, call) do { snd_output_flush(o); int r = call; size_t n = snd_output_buffer_string(o, &m); K(fn, s, "%s %s", E(r), n > 0 ? "wrote" : "empty"); } while (0)
    DUMP("snd_pcm_dump", snd_pcm_dump(p, o)); DUMP("snd_pcm_dump_setup", snd_pcm_dump_setup(p, o));
    DUMP("snd_pcm_dump_hw_setup", snd_pcm_dump_hw_setup(p, o)); DUMP("snd_pcm_dump_sw_setup", snd_pcm_dump_sw_setup(p, o));
    DUMP("snd_pcm_hw_params_dump", snd_pcm_hw_params_dump(hw2, o)); DUMP("snd_pcm_sw_params_dump", snd_pcm_sw_params_dump(sw2, o));
    snd_pcm_status_t *st; snd_pcm_status_alloca(&st); snd_pcm_status(p, st);
    DUMP("snd_pcm_status_dump", snd_pcm_status_dump(st, o));
    snd_output_close(o); }
  snd_pcm_info_t *in; snd_pcm_info_alloca(&in);
  G("snd_pcm_info", snd_pcm_info(p, in), "%s", "");
  K("snd_pcm_info_get_card", s, "%d %u %u %d '%s' '%s' '%s' %d %d %u %u", snd_pcm_info_get_card(in), snd_pcm_info_get_device(in), snd_pcm_info_get_subdevice(in),
    snd_pcm_info_get_stream(in), snd_pcm_info_get_id(in), snd_pcm_info_get_name(in), snd_pcm_info_get_subdevice_name(in),
    snd_pcm_info_get_class(in), snd_pcm_info_get_subclass(in), snd_pcm_info_get_subdevices_count(in), snd_pcm_info_get_subdevices_avail(in));
  { snd_pcm_chmap_t *m = snd_pcm_get_chmap(p); K("snd_pcm_get_chmap", s, "%s %u", m ? "map" : "null", m ? m->channels : 0); free(m); }
  { snd_pcm_chmap_query_t **q = snd_pcm_query_chmaps(p); K("snd_pcm_query_chmaps", s, "%s", q ? "list" : "null"); if (q) snd_pcm_free_chmaps(q); }
  { struct { unsigned n; unsigned pos[2]; } cm = { 2, { SND_CHMAP_FL, SND_CHMAP_FR } }; K("snd_pcm_set_chmap", s, "%s", E(snd_pcm_set_chmap(p, (void *)&cm))); }
  K("snd_pcm_hw_free", s, "%s", E(snd_pcm_hw_free(p)));
  K("snd_pcm_state", "after hw_free", "%s", S(p));
  snd_pcm_close(p);
}

// What each call answers in each state.
static void calls(snd_pcm_t *p, const char *c) {
  snd_pcm_sframes_t n, d;
  K("state", c, "%s", S(p));
  K("snd_pcm_avail_update", c, "%s", E(snd_pcm_avail_update(p)));
  K("snd_pcm_delay", c, "%s", E(snd_pcm_delay(p, &d)));
  K("snd_pcm_hwsync", c, "%s", E(snd_pcm_hwsync(p)));
  K("snd_pcm_resume", c, "%s", E(snd_pcm_resume(p)));
  n = snd_pcm_rewindable(p); K("snd_pcm_rewindable", c, "%s", E(n));
  n = snd_pcm_forwardable(p); K("snd_pcm_forwardable", c, "%s", E(n));
  K("snd_pcm_rewind", c, "%s", E(snd_pcm_rewind(p, 0)));
  K("snd_pcm_forward", c, "%s", E(snd_pcm_forward(p, 0)));
}

static void setup(snd_pcm_t *p, unsigned period, unsigned buffer) {
  snd_pcm_hw_params_t *hw; snd_pcm_hw_params_alloca(&hw);
  snd_pcm_hw_params_any(p, hw); snd_pcm_hw_params_set_access(p, hw, SND_PCM_ACCESS_RW_INTERLEAVED);
  snd_pcm_hw_params_set_format(p, hw, SND_PCM_FORMAT_S16_LE); snd_pcm_hw_params_set_channels(p, hw, 2); snd_pcm_hw_params_set_rate(p, hw, 48000, 0);
  snd_pcm_uframes_t a = period, b = buffer; snd_pcm_hw_params_set_period_size_near(p, hw, &a, 0); snd_pcm_hw_params_set_buffer_size_near(p, hw, &b);
  snd_pcm_hw_params(p, hw);
}

static void states(void) {
  snd_pcm_t *p = open_dev(0, 0);
  snd_pcm_status_t *st; snd_pcm_status_alloca(&st);
  calls(p, "open");
  K("snd_pcm_prepare", "open", "%s", E(snd_pcm_prepare(p)));
  K("snd_pcm_start", "open", "%s", E(snd_pcm_start(p)));
  K("snd_pcm_drop", "open", "%s", E(snd_pcm_drop(p)));
  K("snd_pcm_drain", "open", "%s", E(snd_pcm_drain(p)));
  K("snd_pcm_pause", "open", "%s", E(snd_pcm_pause(p, 1)));
  K("snd_pcm_writei", "open", "%s", E(snd_pcm_writei(p, buf, 10)));
  setup(p, 1024, 8192);
  calls(p, "prepared");
  K("snd_pcm_pause", "prepared", "%s", E(snd_pcm_pause(p, 1)));
  K("snd_pcm_start", "prepared empty", "%s", E(snd_pcm_start(p)));
  K("state", "after start empty", "%s", S(p));
  snd_pcm_drop(p); calls(p, "setup");
  K("snd_pcm_start", "setup", "%s", E(snd_pcm_start(p)));
  K("snd_pcm_writei", "setup", "%s", E(snd_pcm_writei(p, buf, 10)));
  K("snd_pcm_drain", "setup", "%s", E(snd_pcm_drain(p)));
  snd_pcm_prepare(p);
  K("snd_pcm_writei", "zero frames", "%ld", (long)snd_pcm_writei(p, buf, 0));
  K("snd_pcm_readi", "on playback", "%s", E(snd_pcm_readi(p, buf, 10)));
  K("snd_pcm_writen", "interleaved access", "%s", E(snd_pcm_writen(p, (void *[]){ buf, buf }, 10)));
  snd_pcm_drop(p); snd_pcm_prepare(p);
  K("snd_pcm_writei", "one period", "%ld", (long)snd_pcm_writei(p, buf, 1024));
  K("state", "written one period", "%s", S(p));
  snd_pcm_writei(p, buf, 7168);
  usleep(30000);
  calls(p, "running");
  K("snd_pcm_hw_params_current", "running", "%s", E(0));
  K("snd_pcm_start", "running", "%s", E(snd_pcm_start(p)));
  K("snd_pcm_prepare", "running", "%s", E(snd_pcm_prepare(p)));
  K("state", "after prepare running", "%s", S(p));
  snd_pcm_drop(p); snd_pcm_prepare(p); snd_pcm_writei(p, buf, 8192); usleep(30000);
  K("snd_pcm_status", "running", "%s", E(snd_pcm_status(p, st)));
  K("snd_pcm_status_get_state", "running", "%s", snd_pcm_state_name(snd_pcm_status_get_state(st)));
  K("snd_pcm_status_get_delay", "running", "%s", snd_pcm_status_get_delay(st) > 0 ? "positive" : "not");
  K("snd_pcm_status_get_avail", "running", "%s", snd_pcm_status_get_avail(st) <= 8192 ? "within" : "beyond");
  K("snd_pcm_status_get_avail_max", "running", "%s", (long)snd_pcm_status_get_avail_max(st) >= 0 ? "ok" : "neg");
  K("snd_pcm_status_get_overrange", "running", "%lu", (unsigned long)snd_pcm_status_get_overrange(st));
  { snd_timestamp_t a; snd_htimestamp_t h;
    snd_pcm_status_get_tstamp(st, &a); K("snd_pcm_status_get_tstamp", "running", "%s", a.tv_sec > 0 ? "set" : "zero");
    snd_pcm_status_get_htstamp(st, &h); K("snd_pcm_status_get_htstamp", "running", "%s", h.tv_sec > 0 ? "set" : "zero");
    snd_pcm_status_get_trigger_tstamp(st, &a); K("snd_pcm_status_get_trigger_tstamp", "running", "%s", a.tv_sec > 0 ? "set" : "zero");
    snd_pcm_status_get_trigger_htstamp(st, &h); K("snd_pcm_status_get_trigger_htstamp", "running", "%s", h.tv_sec > 0 ? "set" : "zero");
    snd_pcm_status_get_audio_htstamp(st, &h); K("snd_pcm_status_get_audio_htstamp", "running", "%s", h.tv_sec >= 0 ? "ok" : "neg");
    snd_pcm_status_get_driver_htstamp(st, &h); K("snd_pcm_status_get_driver_htstamp", "running", "%s", h.tv_sec >= 0 ? "ok" : "neg");
    snd_pcm_audio_tstamp_report_t rep; snd_pcm_status_get_audio_htstamp_report(st, &rep); K("snd_pcm_status_get_audio_htstamp_report", "running", "%u", rep.valid);
    snd_pcm_audio_tstamp_config_t cf = { 0 }; snd_pcm_status_set_audio_htstamp_config(st, &cf); K("snd_pcm_status_set_audio_htstamp_config", "running", "ok%s", "");
    snd_pcm_status_t *s2; snd_pcm_status_malloc(&s2); snd_pcm_status_copy(s2, st); K("snd_pcm_status_copy", "running", "%s", snd_pcm_state_name(snd_pcm_status_get_state(s2))); snd_pcm_status_free(s2); }
  { snd_pcm_uframes_t av = 0; snd_htimestamp_t h; int r = snd_pcm_htimestamp(p, &av, &h); K("snd_pcm_htimestamp", "running", "%s %s", E(r), av <= 8192 ? "within" : "beyond"); }
  { snd_pcm_uframes_t before; snd_pcm_sframes_t r = snd_pcm_rewindable(p); K("snd_pcm_rewindable", "running full", "%s", r > 1000 ? "much" : r >= 0 ? "little" : E(r));
    r = snd_pcm_rewind(p, 2000); K("snd_pcm_rewind", "2000", "%ld", (long)(r < 0 ? r : r)); r = snd_pcm_avail_update(p); K("snd_pcm_avail_update", "after rewind", "%s", r >= 2000 ? "freed" : "not"); before = 0; (void)before;
    r = snd_pcm_forward(p, 500); K("snd_pcm_forward", "500", "%ld", (long)r); }
  K("snd_pcm_pause", "running on", "%s", E(snd_pcm_pause(p, 1)));
  K("state", "paused", "%s", S(p));
  { snd_pcm_sframes_t d1 = 0, d2 = 0; snd_pcm_delay(p, &d1); usleep(200000); snd_pcm_delay(p, &d2); K("snd_pcm_delay", "paused still", "%s", labs(d1 - d2) < 100 ? "yes" : "moves"); }
  K("snd_pcm_pause", "paused on again", "%s", E(snd_pcm_pause(p, 1)));
  K("snd_pcm_writei", "paused", "%s", E(snd_pcm_writei(p, buf, 10)));
  K("snd_pcm_pause", "off", "%s", E(snd_pcm_pause(p, 0)));
  K("state", "resumed", "%s", S(p));
  K("snd_pcm_pause", "off when running", "%s", E(snd_pcm_pause(p, 0)));
  K("snd_pcm_reset", "running", "%s", E(snd_pcm_reset(p)));
  K("state", "after reset", "%s", S(p));
  snd_pcm_writei(p, buf, 4096);
  usleep(500000);
  calls(p, "xrun");
  K("snd_pcm_writei", "xrun", "%s", E(snd_pcm_writei(p, buf, 10)));
  K("snd_pcm_pause", "xrun", "%s", E(snd_pcm_pause(p, 1)));
  K("snd_pcm_start", "xrun", "%s", E(snd_pcm_start(p)));
  K("snd_pcm_status", "xrun", "%s", E(snd_pcm_status(p, st)));
  K("snd_pcm_status_get_state", "xrun", "%s", snd_pcm_state_name(snd_pcm_status_get_state(st)));
  K("snd_pcm_recover", "-EPIPE", "%s", E(snd_pcm_recover(p, -EPIPE, 1)));
  K("state", "recovered", "%s", S(p));
  K("snd_pcm_recover", "-EINTR", "%s", E(snd_pcm_recover(p, -EINTR, 1)));
  K("snd_pcm_recover", "-ESTRPIPE", "%s", E(snd_pcm_recover(p, -ESTRPIPE, 1)));
  K("snd_pcm_recover", "-EBADF", "%s", E(snd_pcm_recover(p, -EBADF, 1)));
  snd_pcm_writei(p, buf, 2000);
  K("snd_pcm_drain", "before start threshold", "%s", E(snd_pcm_drain(p)));
  K("state", "drained", "%s", S(p));
  snd_pcm_prepare(p);
  K("snd_pcm_drain", "nothing written", "%s", E(snd_pcm_drain(p)));
  K("state", "drained empty", "%s", S(p));
  snd_pcm_prepare(p); snd_pcm_nonblock(p, 1); snd_pcm_writei(p, buf, 8192);
  K("snd_pcm_drain", "nonblock", "%s", E(snd_pcm_drain(p)));
  K("state", "draining", "%s", S(p));
  K("snd_pcm_writei", "draining", "%s", E(snd_pcm_writei(p, buf, 10)));
  usleep(600000);
  K("state", "drained later", "%s", S(p));
  snd_pcm_drop(p); snd_pcm_prepare(p);
  K("snd_pcm_wait", "empty buffer", "%d", snd_pcm_wait(p, 1000));
  snd_pcm_writei(p, buf, 8192);
  K("snd_pcm_wait", "full, 0 ms", "%d", snd_pcm_wait(p, 0));
  K("snd_pcm_wait", "full, -1", "%d", snd_pcm_wait(p, -1));
  snd_pcm_t *q = open_dev(0, 0);
  K("snd_pcm_link", "two", "%s", E(snd_pcm_link(p, q)));
  K("snd_pcm_unlink", "two", "%s", E(snd_pcm_unlink(q)));
  K("snd_pcm_abort", "running", "%s", E(snd_pcm_abort(p)));
  snd_pcm_close(q);
  K("snd_pcm_close", "running", "%s", E(snd_pcm_close(p)));
  K("snd_pcm_set_params", "bad rate", "%s", E((p = open_dev(0, 0), snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 0, 1, 100000))));
  K("snd_pcm_set_params", "bad channels", "%s", E(snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 0, 48000, 1, 100000)));
  K("snd_pcm_set_params", "latency 0", "%s", E(snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 48000, 1, 0)));
  snd_pcm_close(p);
  snd_pcm_t *z = 0;
  K("snd_pcm_open", "bad stream", "%s", E(snd_pcm_open(&z, "default", 7, 0)));
  K("snd_pcm_open_fallback", "n", "%s", E(snd_config_update() < 0 ? -1 : 0));
  { snd_config_t *top; snd_config_update_ref(&top); K("snd_pcm_open_lconf", "default", "%s", E(snd_pcm_open_lconf(&z, "default", 0, 0, top))); if (z) snd_pcm_close(z); }
}

static void mmaps(void) {
  snd_pcm_t *p = open_dev(0, 0);
  snd_pcm_hw_params_t *hw; snd_pcm_hw_params_alloca(&hw);
  snd_pcm_hw_params_any(p, hw);
  int mm = snd_pcm_hw_params_set_access(p, hw, SND_PCM_ACCESS_MMAP_INTERLEAVED);
  K("snd_pcm_hw_params_set_access", "mmap", "%s", E(mm));
  snd_pcm_hw_params_set_format(p, hw, SND_PCM_FORMAT_S16_LE); snd_pcm_hw_params_set_channels(p, hw, 2); snd_pcm_hw_params_set_rate(p, hw, 48000, 0);
  K("snd_pcm_hw_params", "mmap", "%s", E(snd_pcm_hw_params(p, hw)));
  snd_pcm_uframes_t done = 0; int bad = 0;
  for (int i = 0; mm >= 0 && i < 40 && done < 24000; i++) {
    const snd_pcm_channel_area_t *a; snd_pcm_uframes_t off, fr = 1024;
    snd_pcm_sframes_t av = snd_pcm_avail_update(p); if (av < 1024) { if (snd_pcm_state(p) == SND_PCM_STATE_PREPARED) snd_pcm_start(p); snd_pcm_wait(p, 500); continue; }
    if (snd_pcm_mmap_begin(p, &a, &off, &fr) < 0) { bad++; break; }
    if (i == 0) K("snd_pcm_channel_area", "interleaved", "step %u %u first %u %u", a[0].step, a[1].step, a[0].first, a[1].first);
    snd_pcm_areas_silence(a, off, 2, fr, SND_PCM_FORMAT_S16_LE);
    snd_pcm_sframes_t c = snd_pcm_mmap_commit(p, off, fr); if (c != (snd_pcm_sframes_t)fr) { bad++; break; }
    done += fr;
  }
  K("snd_pcm_mmap_begin", "loop", "%s %d", done >= 24000 ? "fed" : "starved", bad);
  if (mm >= 0) K("snd_pcm_mmap_writei", "mmap access", "%s", E(snd_pcm_mmap_writei(p, buf, 100)));
  K("snd_pcm_writei", "mmap access", "%s", E(snd_pcm_writei(p, buf, 100)));
  snd_pcm_close(p);
  p = open_dev(0, 0);
  K("snd_pcm_set_params", "noninterleaved", "%s", E(snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_NONINTERLEAVED, 2, 48000, 1, 100000)));
  { void *bufs[2] = { buf, buf + 48000 }; K("snd_pcm_writen", "noninterleaved", "%s", N(snd_pcm_writen(p, bufs, 1000)));  }
  snd_pcm_close(p);
  p = open_dev(1, 0);
  K("snd_pcm_set_params", "capture", "%s", E(snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 48000, 1, 100000)));
  K("state", "capture prepared", "%s", S(p));
  K("snd_pcm_readi", "capture", "%ld", (long)snd_pcm_readi(p, buf, 4800));
  K("state", "capture read", "%s", S(p));
  K("snd_pcm_writei", "on capture", "%s", E(snd_pcm_writei(p, buf, 10)));
  usleep(400000);
  K("snd_pcm_readi", "capture overrun", "%s", E(snd_pcm_readi(p, buf, 4800)));
  K("snd_pcm_recover", "capture", "%s", E(snd_pcm_recover(p, -EPIPE, 1)));
  K("snd_pcm_readi", "after recover", "%ld", (long)snd_pcm_readi(p, buf, 480));
  K("snd_pcm_nonblock", "capture", "%s", E(snd_pcm_nonblock(p, 1)));
  { snd_pcm_drop(p); snd_pcm_prepare(p); snd_pcm_start(p); long r = snd_pcm_readi(p, buf, 4800); K("snd_pcm_readi", "nonblock at once", "%s", r == -EAGAIN ? "EAGAIN" : r >= 0 ? "some" : E(r)); }
  { void *bufs[2] = { buf, buf + 48000 }; K("snd_pcm_readn", "interleaved access", "%s", E(snd_pcm_readn(p, bufs, 10)));  }
  snd_pcm_close(p);
  // The area helpers on plain memory.
  short src[64], dst[64]; for (int i = 0; i < 64; i++) src[i] = i, dst[i] = -1;
  snd_pcm_channel_area_t sa[2] = { { src, 0, 32 }, { src, 16, 32 } }, da[2] = { { dst, 0, 32 }, { dst, 16, 32 } };
  { int r = snd_pcm_area_copy(&da[0], 1, &sa[1], 2, 3, SND_PCM_FORMAT_S16_LE); K("snd_pcm_area_copy", "n", "%s %d %d", E(r), dst[2], dst[4]); }
  { int r = snd_pcm_areas_copy(da, 0, sa, 4, 2, 8, SND_PCM_FORMAT_S16_LE); K("snd_pcm_areas_copy", "n", "%s %d %d", E(r), dst[0], dst[1]); }
  { int r = snd_pcm_areas_copy_wrap(da, 14, 16, sa, 0, 16, 2, 8, SND_PCM_FORMAT_S16_LE); K("snd_pcm_areas_copy_wrap", "n", "%s %d %d", E(r), dst[28], dst[0]); }
  { int r = snd_pcm_area_silence(&da[0], 0, 4, SND_PCM_FORMAT_S16_LE); K("snd_pcm_area_silence", "n", "%s %d %d", E(r), dst[0], dst[1]); }
  { int r = snd_pcm_areas_silence(da, 0, 2, 4, SND_PCM_FORMAT_U8); K("snd_pcm_areas_silence", "n", "%s %d %d", E(r), dst[0], dst[1]); }
  K("snd_pcm_bytes_to_frames", "n", "ok%s", "");
  p = open_dev(0, 0); setup(p, 1024, 4096);
  K("snd_pcm_bytes_to_frames", "s16x2", "%ld %ld %ld %ld", (long)snd_pcm_bytes_to_frames(p, 4096), (long)snd_pcm_frames_to_bytes(p, 100), snd_pcm_bytes_to_samples(p, 100), (long)snd_pcm_samples_to_bytes(p, 100));
  snd_pcm_close(p);
}

static void mixer(void) {
  snd_mixer_t *m; K("snd_mixer_open", "n", "%s", E(snd_mixer_open(&m, 0)));
  K("snd_mixer_attach", "default", "%s", E(snd_mixer_attach(m, "default")));
  K("snd_mixer_selem_register", "n", "%s", E(snd_mixer_selem_register(m, 0, 0)));
  K("snd_mixer_load", "n", "%s", E(snd_mixer_load(m)));
  K("snd_mixer_get_count", "n", "%u", snd_mixer_get_count(m));
  snd_mixer_selem_id_t *id; snd_mixer_selem_id_alloca(&id);
  for (snd_mixer_elem_t *e = snd_mixer_first_elem(m); e; e = snd_mixer_elem_next(e)) {
    snd_mixer_selem_get_id(e, id);
    char c[64]; snprintf(c, 64, "%s", snd_mixer_selem_id_get_name(id));
    K("snd_mixer_selem_get_name", c, "%s %u %u", snd_mixer_selem_get_name(e), snd_mixer_selem_get_index(e), snd_mixer_selem_id_get_index(id));
    K("snd_mixer_elem_get_type", c, "%d", snd_mixer_elem_get_type(e));
    K("snd_mixer_elem_info", c, "%s", E(snd_mixer_elem_info(e)));
    K("snd_mixer_elem_value", c, "%s", E(snd_mixer_elem_value(e)));
    K("snd_mixer_elem_empty", c, "%d", snd_mixer_elem_empty(e));
#define BI(fn) K(#fn, c, "%d", fn(e))
    BI(snd_mixer_selem_is_active); BI(snd_mixer_selem_is_playback_mono); K("snd_mixer_selem_is_capture_mono", c, "%s", N(snd_mixer_selem_is_capture_mono(e)));
    BI(snd_mixer_selem_has_playback_volume); BI(snd_mixer_selem_has_playback_volume_joined); BI(snd_mixer_selem_has_capture_volume); BI(snd_mixer_selem_has_capture_volume_joined);
    BI(snd_mixer_selem_has_playback_switch); BI(snd_mixer_selem_has_playback_switch_joined); BI(snd_mixer_selem_has_capture_switch); BI(snd_mixer_selem_has_capture_switch_joined);
    BI(snd_mixer_selem_has_capture_switch_exclusive); BI(snd_mixer_selem_has_common_volume); BI(snd_mixer_selem_has_common_switch);
    BI(snd_mixer_selem_is_enumerated); BI(snd_mixer_selem_is_enum_playback); BI(snd_mixer_selem_is_enum_capture);
    for (int ch = -1; ch <= 3; ch++) K("snd_mixer_selem_has_playback_channel", c, "%d %d %s %s", ch, snd_mixer_selem_has_playback_channel(e, ch), N(snd_mixer_selem_has_capture_channel(e, ch)), snd_mixer_selem_channel_name(ch));
    for (int cap = 0; cap < 2; cap++) {
      int has = cap ? snd_mixer_selem_has_capture_volume(e) : snd_mixer_selem_has_playback_volume(e);
      if (!has) continue;
      char cc[80]; snprintf(cc, 80, "%s %s", c, cap ? "capture" : "playback");
      long lo = -1, hi = -1, v = -1; int sw = -1, r;
#define D(name) (cap ? snd_mixer_selem_##name##_capture : snd_mixer_selem_##name##_playback)
      r = cap ? snd_mixer_selem_get_capture_volume_range(e, &lo, &hi) : snd_mixer_selem_get_playback_volume_range(e, &lo, &hi); K("volume_range", cc, "%s %ld %ld", E(r), lo, hi);
      r = cap ? snd_mixer_selem_get_capture_volume(e, 0, &v) : snd_mixer_selem_get_playback_volume(e, 0, &v); K("get_volume", cc, "%s %ld", E(r), v);
      r = cap ? snd_mixer_selem_set_capture_volume(e, 0, hi / 2) : snd_mixer_selem_set_playback_volume(e, 0, hi / 2); K("set_volume", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_get_capture_volume(e, 1, &v) : snd_mixer_selem_get_playback_volume(e, 1, &v); K("get_volume ch1", cc, "%s %ld", E(r), v);
      r = cap ? snd_mixer_selem_set_capture_volume_all(e, hi) : snd_mixer_selem_set_playback_volume_all(e, hi); K("set_volume_all", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_set_capture_volume(e, 0, hi * 4) : snd_mixer_selem_set_playback_volume(e, 0, hi * 4); K("set_volume beyond", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_get_capture_volume(e, 0, &v) : snd_mixer_selem_get_playback_volume(e, 0, &v); K("get_volume beyond", cc, "%s %s", E(r), v <= hi ? "clamped" : "over");
      r = cap ? snd_mixer_selem_set_capture_volume(e, 0, -5) : snd_mixer_selem_set_playback_volume(e, 0, -5); K("set_volume below", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_set_capture_volume_range(e, 0, 100) : snd_mixer_selem_set_playback_volume_range(e, 0, 100); K("set_range", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_get_capture_volume(e, 1, &v) : snd_mixer_selem_get_playback_volume(e, 1, &v); K("get in new range", cc, "%s %ld", E(r), v);
      lo = hi = 0; r = cap ? snd_mixer_selem_get_capture_dB_range(e, &lo, &hi) : snd_mixer_selem_get_playback_dB_range(e, &lo, &hi); K("dB_range", cc, "%s %ld %ld", E(r), lo, hi);
      r = cap ? snd_mixer_selem_get_capture_dB(e, 0, &v) : snd_mixer_selem_get_playback_dB(e, 0, &v); K("get_dB", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_set_capture_dB(e, 0, 0, 0) : snd_mixer_selem_set_playback_dB(e, 0, 0, 0); K("set_dB", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_set_capture_dB_all(e, 0, 0) : snd_mixer_selem_set_playback_dB_all(e, 0, 0); K("set_dB_all", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_ask_capture_vol_dB(e, 0, &v) : snd_mixer_selem_ask_playback_vol_dB(e, 0, &v); K("ask_vol_dB", cc, "%s", E(r));
      r = cap ? snd_mixer_selem_ask_capture_dB_vol(e, 0, 0, &v) : snd_mixer_selem_ask_playback_dB_vol(e, 0, 0, &v); K("ask_dB_vol", cc, "%s", E(r));
      int hs = cap ? snd_mixer_selem_has_capture_switch(e) : snd_mixer_selem_has_playback_switch(e);
      if (hs) {
        r = cap ? snd_mixer_selem_get_capture_switch(e, 0, &sw) : snd_mixer_selem_get_playback_switch(e, 0, &sw); K("get_switch", cc, "%s %d", E(r), sw);
        r = cap ? snd_mixer_selem_set_capture_switch(e, 0, 0) : snd_mixer_selem_set_playback_switch(e, 0, 0); K("set_switch off", cc, "%s", E(r));
        r = cap ? snd_mixer_selem_get_capture_switch(e, 1, &sw) : snd_mixer_selem_get_playback_switch(e, 1, &sw); K("get_switch ch1", cc, "%s %d", E(r), sw);
        r = cap ? snd_mixer_selem_set_capture_switch_all(e, 1) : snd_mixer_selem_set_playback_switch_all(e, 1); K("set_switch_all", cc, "%s", E(r));
      }
    }
  }
  snd_mixer_selem_id_set_name(id, "Master"); snd_mixer_selem_id_set_index(id, 0);
  K("snd_mixer_find_selem", "Master", "%s", snd_mixer_find_selem(m, id) ? "found" : "none");
  snd_mixer_selem_id_set_name(id, "Nothing");
  K("snd_mixer_find_selem", "Nothing", "%s", snd_mixer_find_selem(m, id) ? "found" : "none");
  { snd_mixer_selem_id_t *i2; snd_mixer_selem_id_malloc(&i2); K("snd_mixer_selem_id_parse", "n", "%s %s %u", E(snd_mixer_selem_id_parse(i2, "'Master',0")), snd_mixer_selem_id_get_name(i2), snd_mixer_selem_id_get_index(i2)); snd_mixer_selem_id_copy(id, i2); K("snd_mixer_selem_id_copy", "n", "%s", snd_mixer_selem_id_get_name(id)); snd_mixer_selem_id_free(i2); }
  K("snd_mixer_last_elem", "n", "%s", snd_mixer_last_elem(m) ? "elem" : "none");
  int n = snd_mixer_poll_descriptors_count(m); struct pollfd pf[8];
  K("snd_mixer_poll_descriptors_count", "n", "%s", n > 0 ? "some" : "none");
  K("snd_mixer_poll_descriptors", "n", "%d", snd_mixer_poll_descriptors(m, pf, 8) == n);
  poll(pf, n, 100); unsigned short rv = 0;
  K("snd_mixer_poll_descriptors_revents", "n", "%s", E(snd_mixer_poll_descriptors_revents(m, pf, n, &rv)));
  K("snd_mixer_handle_events", "n", "%s", E(snd_mixer_handle_events(m)));
  K("snd_mixer_wait", "n", "%s", E(snd_mixer_wait(m, 50)));
  snd_hctl_t *h; K("snd_mixer_get_hctl", "default", "%s", E(snd_mixer_get_hctl(m, "default", &h)));
  K("snd_mixer_detach", "default", "%s", E(snd_mixer_detach(m, "default")));
  snd_mixer_free(m);
  K("snd_mixer_close", "n", "%s", E(snd_mixer_close(m)));
}

int main(int argc, char **argv) {
  setvbuf(stdout, 0, _IOLBF, 0);
  const char *what = argc > 1 ? argv[1] : "nhsmx";
  usleep(1500000);   // past the press that lets a page play
  if (strchr(what, 'n')) names();
  if (strchr(what, 'h')) params(0);
  if (strchr(what, 'c')) params(1);
  if (strchr(what, 's')) states();
  if (strchr(what, 'm')) mmaps();
  if (strchr(what, 'x')) mixer();
  printf("# done\n");
  return 0;
}
