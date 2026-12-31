// The alsa-lib calls alsa_trace.c leaves out, traced the same way: masks, info, exact setters, mixer classes and elements
// a program makes itself.
#include <alsa/asoundlib.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#define K(fn, c, fmt, ...) do { printf("k %s %s = " fmt "\n", fn, c, ##__VA_ARGS__); fflush(stdout); } while (0)
static const char *E(long r) { return r >= 0 ? "ok" : snd_strerror(r); }
static int elem_events;
static int cls_ev(snd_mixer_class_t *c, unsigned mask, snd_hctl_elem_t *h, snd_mixer_elem_t *m) { return 0; }
// A class that makes one element of the first control it is told of, as a program with a mixer of its own does.
static snd_mixer_elem_t *own; static snd_hctl_elem_t *control; static int attached = 1;
static int own_ev(snd_mixer_class_t *c, unsigned mask, snd_hctl_elem_t *h, snd_mixer_elem_t *m) {
  if (mask != SND_CTL_EVENT_MASK_ADD || own) return 0;
  control = h; snd_mixer_elem_new(&own, SND_MIXER_ELEM_SIMPLE, 1, 0, 0); attached = snd_mixer_elem_attach(own, h);
  return snd_mixer_elem_add(own, c);
}
static int mix_cb(snd_mixer_t *m, unsigned mask, snd_mixer_elem_t *e) { elem_events++; return 0; }
static int el_cb(snd_mixer_elem_t *e, unsigned mask) { elem_events++; return 0; }
static int cmp(const snd_mixer_elem_t *a, const snd_mixer_elem_t *b) { return 0; }
static void elem_free(snd_mixer_elem_t *e) {}

int main(void) {
  setvbuf(stdout, 0, _IOLBF, 0);
#define MASK(kind, v1, v2) do { snd_pcm_##kind##_mask_t *a, *b; snd_pcm_##kind##_mask_malloc(&a); snd_pcm_##kind##_mask_alloca(&b); \
    snd_pcm_##kind##_mask_none(a); K("snd_pcm_" #kind "_mask_none", "n", "%d", snd_pcm_##kind##_mask_empty(a)); \
    snd_pcm_##kind##_mask_set(a, v1); snd_pcm_##kind##_mask_set(a, v2); snd_pcm_##kind##_mask_reset(a, v2); \
    K("snd_pcm_" #kind "_mask_test", "n", "%d %d %d", !!snd_pcm_##kind##_mask_test(a, v1), !!snd_pcm_##kind##_mask_test(a, v2), snd_pcm_##kind##_mask_empty(a)); \
    snd_pcm_##kind##_mask_copy(b, a); K("snd_pcm_" #kind "_mask_copy", "n", "%d", !!snd_pcm_##kind##_mask_test(b, v1)); \
    snd_pcm_##kind##_mask_any(a); K("snd_pcm_" #kind "_mask_any", "n", "%d", !!snd_pcm_##kind##_mask_test(a, v2)); \
    K("snd_pcm_" #kind "_mask_sizeof", "n", "%s", snd_pcm_##kind##_mask_sizeof() > 0 ? "some" : "0"); snd_pcm_##kind##_mask_free(a); \
    static const char *f[] = { "free", "malloc", "alloca", "empty", "set", "reset" }; for (int i = 0; i < 6; i++) { char n[64]; snprintf(n, 64, "snd_pcm_" #kind "_mask_%s", f[i]); K(n, "called", "%s", "ok"); } } while (0)
  MASK(access, SND_PCM_ACCESS_RW_INTERLEAVED, SND_PCM_ACCESS_MMAP_INTERLEAVED);
  MASK(format, SND_PCM_FORMAT_S16_LE, SND_PCM_FORMAT_U8);
  MASK(subformat, SND_PCM_SUBFORMAT_STD, SND_PCM_SUBFORMAT_STD);
  usleep(1500000);
  snd_pcm_t *p; if (snd_pcm_open(&p, "default", 0, 0)) return 1;
  snd_pcm_hw_params_t *hw; snd_pcm_hw_params_malloc(&hw); snd_pcm_hw_params_any(p, hw);
  snd_pcm_access_mask_t *am; snd_pcm_access_mask_alloca(&am); K("snd_pcm_hw_params_get_access_mask", "any", "%s", E(snd_pcm_hw_params_get_access_mask(hw, am)));
  snd_pcm_subformat_mask_t *sm; snd_pcm_subformat_mask_alloca(&sm); snd_pcm_hw_params_get_subformat_mask(hw, sm); K("snd_pcm_hw_params_get_subformat_mask", "any", "%d", !!snd_pcm_subformat_mask_test(sm, SND_PCM_SUBFORMAT_STD));
  snd_pcm_subformat_t sf = 9; int r;
  r = snd_pcm_hw_params_set_subformat_first(p, hw, &sf); K("snd_pcm_hw_params_set_subformat_first", "n", "%s %d", E(r), sf);
  sf = 9; r = snd_pcm_hw_params_set_subformat_last(p, hw, &sf); K("snd_pcm_hw_params_set_subformat_last", "n", "%s %d", E(r), sf);
  snd_pcm_subformat_mask_any(sm); K("snd_pcm_hw_params_set_subformat_mask", "any", "%s", E(snd_pcm_hw_params_set_subformat_mask(p, hw, sm)));
  K("snd_pcm_hw_params_set_tick_time", "1000", "%s", E(snd_pcm_hw_params_set_tick_time(p, hw, 1000, 0)));
  { unsigned u = 0, lo = 1, hi = 100000; int d = 0; K("snd_pcm_hw_params_set_tick_time_first", "n", "%s", E(snd_pcm_hw_params_set_tick_time_first(p, hw, &u, &d)));
    K("snd_pcm_hw_params_set_tick_time_last", "n", "%s", E(snd_pcm_hw_params_set_tick_time_last(p, hw, &u, &d)));
    u = 1000; K("snd_pcm_hw_params_set_tick_time_min", "n", "%s", E(snd_pcm_hw_params_set_tick_time_min(p, hw, &u, &d)));
    u = 100000; K("snd_pcm_hw_params_set_tick_time_max", "n", "%s", E(snd_pcm_hw_params_set_tick_time_max(p, hw, &u, &d)));
    K("snd_pcm_hw_params_set_tick_time_minmax", "n", "%s", E(snd_pcm_hw_params_set_tick_time_minmax(p, hw, &lo, &d, &hi, &d))); }
  K("snd_pcm_hw_params_set_periods", "4", "%s", E(snd_pcm_hw_params_set_periods(p, hw, 4, 0)));
  K("snd_pcm_hw_params_set_period_size", "1024", "%s", E(snd_pcm_hw_params_set_period_size(p, hw, 1024, 0)));
  K("snd_pcm_hw_params_set_buffer_size", "4096", "%s", E(snd_pcm_hw_params_set_buffer_size(p, hw, 4096)));
  snd_pcm_hw_params_any(p, hw); snd_pcm_hw_params_set_rate(p, hw, 48000, 0);
  K("snd_pcm_hw_params_set_period_time", "10000", "%s", E(snd_pcm_hw_params_set_period_time(p, hw, 10000, 0)));
  K("snd_pcm_hw_params_set_buffer_time", "100000", "%s", E(snd_pcm_hw_params_set_buffer_time(p, hw, 100000, 0)));
  K("snd_pcm_hw_params_set_buffer_time", "1", "%s", E(snd_pcm_hw_params_set_buffer_time(p, hw, 1, 0)));
  snd_pcm_hw_params_free(hw); K("snd_pcm_hw_params_free", "n", "%s", "ok");
  K("snd_pcm_avail", "open", "%s", E(snd_pcm_avail(p)));
  snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 48000, 1, 100000);
  K("snd_pcm_avail", "prepared", "%s", snd_pcm_avail(p) > 0 ? "frames" : "none");
  snd_pcm_info_t *in, *in2; snd_pcm_info_malloc(&in); snd_pcm_info_malloc(&in2); K("snd_pcm_info_malloc", "n", "%s", "ok");
  K("snd_pcm_info_sizeof", "n", "%s", snd_pcm_info_sizeof() > 0 ? "some" : "0");
  snd_pcm_info_set_device(in, 3); snd_pcm_info_set_subdevice(in, 2); snd_pcm_info_set_stream(in, SND_PCM_STREAM_CAPTURE); snd_pcm_info_copy(in2, in);
  K("snd_pcm_info_set_device", "n", "%u", snd_pcm_info_get_device(in2)); K("snd_pcm_info_set_subdevice", "n", "%u", snd_pcm_info_get_subdevice(in2));
  K("snd_pcm_info_set_stream", "n", "%d", snd_pcm_info_get_stream(in2)); K("snd_pcm_info_copy", "n", "%s", "ok");
  snd_pcm_info(p, in); snd_pcm_info_get_sync(in); K("snd_pcm_info_get_sync", "n", "%s", "ok");
  snd_pcm_info_free(in); snd_pcm_info_free(in2); K("snd_pcm_info_free", "n", "%s", "ok");
  K("snd_pcm_status_sizeof", "n", "%s", snd_pcm_status_sizeof() > 0 ? "some" : "0");
  K("snd_pcm_sw_params_sizeof", "n", "%s", snd_pcm_sw_params_sizeof() > 0 ? "some" : "0");
  { snd_pcm_sw_params_t *s; snd_pcm_sw_params_malloc(&s); snd_pcm_sw_params_free(s); K("snd_pcm_sw_params_free", "n", "%s", "ok"); }
  { snd_pcm_audio_tstamp_config_t cf = { .type_requested = 1 }; unsigned v = 0; snd_pcm_pack_audio_tstamp_config(&v, &cf); K("snd_pcm_pack_audio_tstamp_config", "n", "%u", v);
    snd_pcm_audio_tstamp_report_t rp = { 0 }; snd_pcm_unpack_audio_tstamp_report(0x10001, 77, &rp); K("snd_pcm_unpack_audio_tstamp_report", "n", "%u %u %u %u", rp.valid, rp.actual_type, rp.accuracy_report, rp.accuracy); }
  { snd_pcm_chmap_query_t **q = snd_pcm_query_chmaps_from_hw(0, 0, 0, 0); K("snd_pcm_query_chmaps_from_hw", "no card", "%s", q ? "list" : "null"); }
  snd_pcm_channel_area_t ar = { (void *)1000, 16, 32 };
  K("snd_pcm_channel_area_addr", "n", "%ld", (long)((char *)snd_pcm_channel_area_addr(&ar, 3) - (char *)1000));
  K("snd_pcm_channel_area_step", "n", "%u", snd_pcm_channel_area_step(&ar));
  snd_pcm_close(p);
  // a mixer class of the program's own, with an element it adds
  snd_mixer_t *m; snd_mixer_open(&m, 0);
  snd_mixer_class_t *cl; K("snd_mixer_class_malloc", "n", "%s", E(snd_mixer_class_malloc(&cl)));
  K("snd_mixer_class_sizeof", "n", "%s", snd_mixer_class_sizeof() > 0 ? "some" : "0");
  K("snd_mixer_class_set_event", "n", "%s", E(snd_mixer_class_set_event(cl, cls_ev)));
  K("snd_mixer_class_set_compare", "n", "%s", E(snd_mixer_class_set_compare(cl, cmp)));
  int priv = 5; K("snd_mixer_class_set_private", "n", "%s", E(snd_mixer_class_set_private(cl, &priv)));
  K("snd_mixer_class_set_private_free", "n", "%s", E(snd_mixer_class_set_private_free(cl, 0)));
  K("snd_mixer_class_get_private", "n", "%d", snd_mixer_class_get_private(cl) == &priv);
  K("snd_mixer_class_get_event", "n", "%d", snd_mixer_class_get_event(cl) == cls_ev);
  K("snd_mixer_class_get_compare", "n", "%d", snd_mixer_class_get_compare(cl) == cmp);
  K("snd_mixer_class_get_mixer", "n", "%d", snd_mixer_class_get_mixer(cl) == 0);
  { snd_mixer_class_t *c2; snd_mixer_class_alloca(&c2); snd_mixer_class_copy(c2, cl); K("snd_mixer_class_copy", "n", "%d", snd_mixer_class_get_private(c2) == &priv); K("snd_mixer_class_alloca", "n", "%s", "ok"); }
  K("snd_mixer_class_register", "n", "%s", E(snd_mixer_class_register(cl, m)));
  snd_mixer_set_callback(m, mix_cb); snd_mixer_set_callback_private(m, &priv);
  K("snd_mixer_get_callback_private", "n", "%d", snd_mixer_get_callback_private(m) == &priv);
  K("snd_mixer_set_callback", "n", "%s", "ok"); K("snd_mixer_set_callback_private", "n", "%s", "ok");
  snd_mixer_elem_t *e; K("snd_mixer_elem_new", "n", "%s", E(snd_mixer_elem_new(&e, SND_MIXER_ELEM_SIMPLE, 1, &priv, elem_free)));
  K("snd_mixer_elem_get_private", "n", "%d", snd_mixer_elem_get_private(e) == &priv);
  snd_mixer_elem_set_callback(e, el_cb); snd_mixer_elem_set_callback_private(e, &priv);
  K("snd_mixer_elem_get_callback_private", "n", "%d", snd_mixer_elem_get_callback_private(e) == &priv);
  K("snd_mixer_elem_set_callback", "n", "%s", "ok"); K("snd_mixer_elem_set_callback_private", "n", "%s", "ok");
  r = snd_mixer_elem_add(e, cl); K("snd_mixer_elem_add", "n", "%s %u %d", E(r), snd_mixer_get_count(m), elem_events);
  K("snd_mixer_elem_prev", "one", "%d", snd_mixer_elem_prev(e) == 0);
  r = snd_mixer_elem_value(e); K("snd_mixer_elem_value", "added", "%s %d", E(r), elem_events);
  K("snd_mixer_set_compare", "n", "%s", E(snd_mixer_set_compare(m, cmp)));
  r = snd_mixer_elem_remove(e); K("snd_mixer_elem_remove", "n", "%s %u %d", E(r), snd_mixer_get_count(m), elem_events);
  K("snd_mixer_elem_free", "n", "%s", "ok");
  K("snd_mixer_class_unregister", "n", "%s", E(snd_mixer_class_unregister(cl)));
  K("snd_mixer_selem_id_sizeof", "n", "%s", snd_mixer_selem_id_sizeof() > 0 ? "some" : "0");
  snd_mixer_close(m);
  { snd_hctl_t *h; snd_mixer_open(&m, 0); r = snd_hctl_open(&h, "default", 0); K("snd_mixer_attach_hctl", "default", "%s", r < 0 ? E(r) : E(snd_mixer_attach_hctl(m, h))); if (r >= 0) K("snd_mixer_detach_hctl", "default", "%s", E(snd_mixer_detach_hctl(m, h))); snd_mixer_close(m); }
  { snd_mixer_class_t *c; snd_mixer_class_malloc(&c); snd_mixer_class_free(c); K("snd_mixer_class_free", "never registered", "%s", "ok"); }
  { snd_mixer_class_t *c; snd_mixer_open(&m, 0); snd_mixer_attach(m, "default"); snd_mixer_class_malloc(&c); snd_mixer_class_set_event(c, own_ev); snd_mixer_class_set_compare(c, cmp); snd_mixer_class_register(c, m); snd_mixer_load(m);
    K("snd_mixer_elem_attach", "in its class", "%s empty %d", E(attached), own ? snd_mixer_elem_empty(own) : -1);
    if (own) { r = snd_mixer_elem_detach(own, control); K("snd_mixer_elem_detach", "in its class", "%s empty %d", E(r), snd_mixer_elem_empty(own)); snd_mixer_elem_remove(own); }
    snd_mixer_close(m); }
  snd_mixer_open(&m, 0); snd_mixer_attach(m, "default"); snd_mixer_selem_register(m, 0, 0); snd_mixer_load(m);
  for (snd_mixer_elem_t *s = snd_mixer_first_elem(m); s; s = snd_mixer_elem_next(s)) if (snd_mixer_selem_has_capture_switch_exclusive(s)) K("snd_mixer_selem_get_capture_group", snd_mixer_selem_get_name(s), "%d", snd_mixer_selem_get_capture_group(s)); else K("snd_mixer_selem_has_capture_switch_exclusive", snd_mixer_selem_get_name(s), "%d", 0);
  { snd_mixer_elem_t *s = snd_mixer_first_elem(m); unsigned item = 9; char nm[32] = "";
    K("snd_mixer_selem_get_enum_items", "first", "%s", E(snd_mixer_selem_get_enum_items(s)));
    K("snd_mixer_selem_get_enum_item_name", "first", "%s", E(snd_mixer_selem_get_enum_item_name(s, 0, sizeof nm, nm)));
    K("snd_mixer_selem_get_enum_item", "first", "%s", E(snd_mixer_selem_get_enum_item(s, 0, &item)));
    K("snd_mixer_selem_set_enum_item", "first", "%s", E(snd_mixer_selem_set_enum_item(s, 0, 0))); }
  snd_mixer_close(m);
  printf("# done\n");
  return 0;
}
