// alsa-lib's calls on the "default" device and its mixer, asked the same way of a Linux with a PulseAudio daemon.
#include <alsa/asoundlib.h>
#include <poll.h>
#include <math.h>
#include "common.h"

static short tone[48000 * 2];
#define OK(id, call) do { int r_ = (call); check(id, r_ >= 0, "%s", r_ < 0 ? snd_strerror(r_) : ""); } while (0)

static void playback(void) {
  snd_pcm_t *p;
  int err = snd_pcm_open(&p, "default", SND_PCM_STREAM_PLAYBACK, 0);
  check("snd_pcm_open", err == 0, "%s", snd_strerror(err));
  if (err) return;
  check("snd_pcm_name", snd_pcm_name(p) && !strcmp(snd_pcm_name(p), "default"), "%s", snd_pcm_name(p));
  check("snd_pcm_stream", snd_pcm_stream(p) == SND_PCM_STREAM_PLAYBACK, "?");
  check("snd_pcm_state_open", snd_pcm_state(p) == SND_PCM_STATE_OPEN, "%d", snd_pcm_state(p));
  snd_pcm_hw_params_t *hw; snd_pcm_sw_params_t *sw;
  snd_pcm_hw_params_alloca(&hw); snd_pcm_sw_params_alloca(&sw);
  OK("snd_pcm_hw_params_any", snd_pcm_hw_params_any(p, hw));
  OK("snd_pcm_hw_params_set_access", snd_pcm_hw_params_set_access(p, hw, SND_PCM_ACCESS_RW_INTERLEAVED));
  OK("snd_pcm_hw_params_set_format", snd_pcm_hw_params_set_format(p, hw, SND_PCM_FORMAT_S16_LE));
  OK("snd_pcm_hw_params_set_channels", snd_pcm_hw_params_set_channels(p, hw, 2));
  unsigned rate = 44100, us = 200000, pus = 20000; int dir = 0;
  OK("snd_pcm_hw_params_set_rate_near", snd_pcm_hw_params_set_rate_near(p, hw, &rate, &dir));
  OK("snd_pcm_hw_params_set_buffer_time_near", snd_pcm_hw_params_set_buffer_time_near(p, hw, &us, &dir));
  OK("snd_pcm_hw_params_set_period_time_near", snd_pcm_hw_params_set_period_time_near(p, hw, &pus, &dir));
  OK("snd_pcm_hw_params", snd_pcm_hw_params(p, hw));
  snd_pcm_uframes_t buffer, period;
  snd_pcm_hw_params_get_buffer_size(hw, &buffer); snd_pcm_hw_params_get_period_size(hw, &period, &dir);
  check("hw_params.sizes", rate == 44100 && buffer > period && period > 0, "rate %u buffer %lu period %lu", rate, buffer, period);
  check("snd_pcm_state_prepared", snd_pcm_state(p) == SND_PCM_STATE_PREPARED, "%d", snd_pcm_state(p));
  OK("snd_pcm_sw_params_current", snd_pcm_sw_params_current(p, sw));
  OK("snd_pcm_sw_params_set_start_threshold", snd_pcm_sw_params_set_start_threshold(p, sw, buffer - period));
  OK("snd_pcm_sw_params_set_avail_min", snd_pcm_sw_params_set_avail_min(p, sw, period));
  OK("snd_pcm_sw_params", snd_pcm_sw_params(p, sw));
  snd_pcm_sframes_t avail = snd_pcm_avail(p);
  check("snd_pcm_avail_all", avail == (snd_pcm_sframes_t)buffer, "%ld of %lu", (long)avail, buffer);
  double t0 = now();
  long done = 0;
  while (done < 44100) {
    snd_pcm_sframes_t n = snd_pcm_writei(p, tone + 2 * done, 1024);
    if (n < 0) n = snd_pcm_recover(p, n, 0);
    if (n < 0) { check("snd_pcm_writei", 0, "%s", snd_strerror(n)); break; }
    done += n;
  }
  check("snd_pcm_writei", done >= 44100, "%ld", done);
  check("writei.blocks_in_real_time", now() - t0 > 0.6 && now() - t0 < 1.4, "%.2f s for a second less the buffer", now() - t0);
  check("snd_pcm_state_running", snd_pcm_state(p) == SND_PCM_STATE_RUNNING, "%d", snd_pcm_state(p));
  snd_pcm_sframes_t delay = 0;
  OK("snd_pcm_delay", snd_pcm_delay(p, &delay));
  check("delay.within_reason", delay > 0 && delay < 44100, "%ld", (long)delay);
  snd_pcm_status_t *st; snd_pcm_status_alloca(&st);
  OK("snd_pcm_status", snd_pcm_status(p, st));
  snd_pcm_uframes_t av; snd_htimestamp_t ts;
  OK("snd_pcm_htimestamp", snd_pcm_htimestamp(p, &av, &ts));
  OK("snd_pcm_avail_update", (int)snd_pcm_avail_update(p));
  snd_pcm_sframes_t a2 = 0, d2 = 0;
  OK("snd_pcm_avail_delay", snd_pcm_avail_delay(p, &a2, &d2));
  OK("snd_pcm_hwsync", snd_pcm_hwsync(p));
  int can = snd_pcm_hw_params_can_pause(hw);
  if (can) {
    OK("snd_pcm_pause", snd_pcm_pause(p, 1));
    check("pause.state", snd_pcm_state(p) == SND_PCM_STATE_PAUSED, "%d", snd_pcm_state(p));
    OK("snd_pcm_pause_off", snd_pcm_pause(p, 0));
  } else check("snd_pcm_pause", 1, "");
  OK("snd_pcm_drain", snd_pcm_drain(p));
  check("drain.state_setup", snd_pcm_state(p) == SND_PCM_STATE_SETUP, "%d", snd_pcm_state(p));
  OK("snd_pcm_prepare", snd_pcm_prepare(p));
  snd_pcm_writei(p, tone, buffer);
  OK("snd_pcm_drop", snd_pcm_drop(p));
  check("drop.state_setup", snd_pcm_state(p) == SND_PCM_STATE_SETUP, "%d", snd_pcm_state(p));
  // An underrun: nothing written for longer than the buffer.
  snd_pcm_prepare(p);
  for (int i = 0; i < 20; i++) snd_pcm_writei(p, tone, period);
  usleep(800000);
  snd_pcm_sframes_t n = snd_pcm_writei(p, tone, period);
  check("underrun.EPIPE", n == -EPIPE || n > 0, "%ld", (long)n);
  check("underrun.said", n == -EPIPE, "writei returned %ld after a gap", (long)n);
  if (n < 0) { OK("snd_pcm_recover", snd_pcm_recover(p, n, 1)); n = snd_pcm_writei(p, tone, period); check("underrun.recovers", n == (snd_pcm_sframes_t)period, "%ld", (long)n); }
  OK("snd_pcm_nonblock", snd_pcm_nonblock(p, 1));
  snd_pcm_drop(p); snd_pcm_prepare(p);
  long total = 0; snd_pcm_sframes_t r = 0;
  while ((r = snd_pcm_writei(p, tone, period)) > 0) total += r;
  check("nonblock.EAGAIN", r == -EAGAIN && total > 0 && total <= (long)buffer + (long)period * 4, "%ld after %ld", (long)r, total);
  int count = snd_pcm_poll_descriptors_count(p);
  check("snd_pcm_poll_descriptors_count", count > 0, "%d", count);
  struct pollfd pf[8];
  check("snd_pcm_poll_descriptors", snd_pcm_poll_descriptors(p, pf, 8) == count, "?");
  double p0 = now();
  int ready = 0;
  while (!ready && now() - p0 < 2) {
    poll(pf, count, 1000);
    unsigned short revents = 0;
    snd_pcm_poll_descriptors_revents(p, pf, count, &revents);
    ready = revents & POLLOUT;
  }
  check("snd_pcm_poll_descriptors_revents", ready, "never writable");
  snd_pcm_nonblock(p, 0);
  check("snd_pcm_wait", snd_pcm_wait(p, 1000) == 1, "%d", snd_pcm_wait(p, 100));
  OK("snd_pcm_close", snd_pcm_close(p));
}

static void specs(void) {
  static const struct { const char *id; snd_pcm_format_t f; } formats[] = {
    { "S8", SND_PCM_FORMAT_S8 }, { "U8", SND_PCM_FORMAT_U8 }, { "S16_LE", SND_PCM_FORMAT_S16_LE }, { "S16_BE", SND_PCM_FORMAT_S16_BE },
    { "S24_LE", SND_PCM_FORMAT_S24_LE }, { "S24_BE", SND_PCM_FORMAT_S24_BE }, { "S32_LE", SND_PCM_FORMAT_S32_LE }, { "S32_BE", SND_PCM_FORMAT_S32_BE },
    { "FLOAT_LE", SND_PCM_FORMAT_FLOAT_LE }, { "FLOAT_BE", SND_PCM_FORMAT_FLOAT_BE }, { "FLOAT64_LE", SND_PCM_FORMAT_FLOAT64_LE },
    { "S24_3LE", SND_PCM_FORMAT_S24_3LE }, { "S24_3BE", SND_PCM_FORMAT_S24_3BE }, { "MU_LAW", SND_PCM_FORMAT_MU_LAW }, { "A_LAW", SND_PCM_FORMAT_A_LAW },
    { "IMA_ADPCM", SND_PCM_FORMAT_IMA_ADPCM }, { "U16_LE", SND_PCM_FORMAT_U16_LE },
  };
  static char silence[48000 * 32];
  for (size_t i = 0; i < sizeof formats / sizeof *formats; i++) {
    for (int plug = 0; plug < 1; plug++) {
      snd_pcm_t *p; char id[64];
      snprintf(id, sizeof id, "format.%s", formats[i].id);
      int err = snd_pcm_open(&p, "default", SND_PCM_STREAM_PLAYBACK, 0);
      if (!err) err = snd_pcm_set_params(p, formats[i].f, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 48000, 1, 100000);
      if (!err) { long n = snd_pcm_writei(p, silence, 4800); if (n < 0) err = n; else err = snd_pcm_drain(p); }
      check(id, err == 0, "%s", snd_strerror(err));
      snd_pcm_close(p);
    }
  }
  static const unsigned rates[] = { 4000, 8000, 22050, 96000, 192000 };
  static const int chans[] = { 1, 3, 6, 8 };
  char bad[256] = "";
  for (int i = 0; i < 5; i++) for (int c = 0; c < 4; c++) {
    snd_pcm_t *p;
    int err = snd_pcm_open(&p, "default", SND_PCM_STREAM_PLAYBACK, 0);
    if (!err) err = snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, chans[c], rates[i], 1, 100000);
    if (!err) { long n = snd_pcm_writei(p, silence, rates[i] / 10); err = n < 0 ? (int)n : snd_pcm_drain(p); }
    if (err) snprintf(bad + strlen(bad), sizeof bad - strlen(bad), " %uHz/%d:%s", rates[i], chans[c], snd_strerror(err));
    snd_pcm_close(p);
  }
  check("rates_and_channels", !bad[0], "%s", bad);
  snd_pcm_t *p;
  int err = snd_pcm_open(&p, "plughw:0", SND_PCM_STREAM_PLAYBACK, 0);
  printf("# plughw:0 %s\n", err ? snd_strerror(err) : "opened");
  check("open.unknown_device", snd_pcm_open(&p, "no-such-device", SND_PCM_STREAM_PLAYBACK, 0) < 0, "opened");
  err = snd_pcm_open(&p, "pulse", SND_PCM_STREAM_PLAYBACK, 0);
  check("open.pulse", !err, "%s", snd_strerror(err));
  if (!err) snd_pcm_close(p);
  err = snd_pcm_open(&p, "sysdefault", SND_PCM_STREAM_PLAYBACK, 0);
  printf("# sysdefault %s\n", err ? snd_strerror(err) : "opened");
  if (!err) snd_pcm_close(p);
  // Two devices open at once, then both played.
  snd_pcm_t *a, *b;
  int e1 = snd_pcm_open(&a, "default", SND_PCM_STREAM_PLAYBACK, 0), e2 = snd_pcm_open(&b, "default", SND_PCM_STREAM_PLAYBACK, 0);
  check("two_devices", !e1 && !e2 && !snd_pcm_set_params(a, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 48000, 1, 100000) && !snd_pcm_set_params(b, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 44100, 1, 100000), "%d %d", e1, e2);
  if (!e1) snd_pcm_close(a);
  if (!e2) snd_pcm_close(b);
  err = snd_pcm_open(&p, "default", SND_PCM_STREAM_PLAYBACK, 0);
  if (!err) {
    err = snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_MMAP_INTERLEAVED, 2, 48000, 1, 100000);
    long n = err ? err : snd_pcm_mmap_writei(p, silence, 9600);
    check("snd_pcm_mmap_writei", n == 9600, "%s", n < 0 ? snd_strerror(n) : "short");
    snd_pcm_drain(p); snd_pcm_close(p);
  }
}

static void hints(void) {
  void **hints;
  int err = snd_device_name_hint(-1, "pcm", &hints);
  int found = 0, n = 0;
  if (!err) {
    for (void **h = hints; *h; h++) {
      char *name = snd_device_name_get_hint(*h, "NAME");
      if (name) { n++; if (!strcmp(name, "default")) found = 1; free(name); }
    }
    snd_device_name_free_hint(hints);
  }
  check("snd_device_name_hint", !err && found, "err %d, %d names, default %d", err, n, found);
  int card = -1;
  check("snd_card_next", snd_card_next(&card) == 0, "?");
  printf("# first card %d, hints %d\n", card, n);
}

static void mixer(void) {
  snd_mixer_t *m;
  OK("snd_mixer_open", snd_mixer_open(&m, 0));
  int err = snd_mixer_attach(m, "default");
  check("snd_mixer_attach", !err, "%s", snd_strerror(err));
  if (err) return;
  OK("snd_mixer_selem_register", snd_mixer_selem_register(m, NULL, NULL));
  OK("snd_mixer_load", snd_mixer_load(m));
  snd_mixer_selem_id_t *sid; snd_mixer_selem_id_alloca(&sid);
  snd_mixer_selem_id_set_index(sid, 0);
  snd_mixer_selem_id_set_name(sid, "Master");
  snd_mixer_elem_t *e = snd_mixer_find_selem(m, sid);
  check("mixer.Master", e != NULL, "none of %u", snd_mixer_get_count(m));
  for (snd_mixer_elem_t *x = snd_mixer_first_elem(m); x; x = snd_mixer_elem_next(x)) printf("# mixer element %s\n", snd_mixer_selem_get_name(x));
  if (e) {
    long lo, hi, v;
    OK("snd_mixer_selem_get_playback_volume_range", snd_mixer_selem_get_playback_volume_range(e, &lo, &hi));
    OK("snd_mixer_selem_set_playback_volume_all", snd_mixer_selem_set_playback_volume_all(e, lo + (hi - lo) / 2));
    snd_mixer_handle_events(m);
    OK("snd_mixer_selem_get_playback_volume", snd_mixer_selem_get_playback_volume(e, SND_MIXER_SCHN_FRONT_LEFT, &v));
    check("mixer.volume_kept", labs(v - (lo + (hi - lo) / 2)) <= 1, "%ld in %ld..%ld", v, lo, hi);
    int on = -1;
    OK("snd_mixer_selem_set_playback_switch_all", snd_mixer_selem_set_playback_switch_all(e, 0));
    snd_mixer_handle_events(m);
    snd_mixer_selem_get_playback_switch(e, SND_MIXER_SCHN_FRONT_LEFT, &on);
    check("mixer.switch_kept", on == 0, "%d", on);
    snd_mixer_selem_set_playback_switch_all(e, 1);
    snd_mixer_selem_set_playback_volume_all(e, hi);
  }
  snd_mixer_selem_id_set_name(sid, "Capture");
  check("mixer.Capture", snd_mixer_find_selem(m, sid) != NULL, "none");
  snd_mixer_close(m);
  snd_ctl_t *ctl;
  err = snd_ctl_open(&ctl, "default", 0);
  check("snd_ctl_open", !err, "%s", snd_strerror(err));
  if (!err) {
    snd_ctl_card_info_t *info; snd_ctl_card_info_alloca(&info);
    OK("snd_ctl_card_info", snd_ctl_card_info(ctl, info));
    printf("# card %s\n", snd_ctl_card_info_get_name(info));
    snd_ctl_close(ctl);
  }
}

int main(int argc, char **argv) {
  const char *only = argc > 1 ? argv[1] : "pshm";
  for (int i = 0; i < 48000; i++) tone[2 * i] = tone[2 * i + 1] = (short)(3000 * sin(2 * M_PI * 440 * i / 44100.0));
  if (strchr(only, 'p')) playback();
  if (strchr(only, 's')) specs();
  if (strchr(only, 'h')) hints();
  if (strchr(only, 'm')) mixer();
  printf("# done\n");
  return 0;
}
