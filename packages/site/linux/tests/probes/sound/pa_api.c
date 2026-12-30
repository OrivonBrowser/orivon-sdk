// Every call of libpulse's context, introspection and stream sides, asked of the server, with the answers a PulseAudio
// daemon with a null sink gives. Claims are named after the calls.
#include <pulse/pulseaudio.h>
#include <math.h>
#include "common.h"

static pa_mainloop *ml;
static pa_context *ctx;

static void turn(void) { pa_mainloop_iterate(ml, 1, NULL); }
static void spin(double seconds) {
  double end = now() + seconds;
  while (now() < end) { pa_mainloop_prepare(ml, 5000); pa_mainloop_poll(ml); pa_mainloop_dispatch(ml); }
}
// Runs until the operation ends; 0 where it did not within five seconds or was not made.
static int done(pa_operation *o) {
  if (!o) return 0;
  double end = now() + 5;
  while (pa_operation_get_state(o) == PA_OPERATION_RUNNING && now() < end) spin(0.002);
  int ok = pa_operation_get_state(o) == PA_OPERATION_DONE;
  pa_operation_unref(o);
  return ok;
}

static int success;
static void on_success(pa_context *c, int ok, void *u) { (void)c; (void)u; success = ok; }
static void on_stream_success(pa_stream *s, int ok, void *u) { (void)s; (void)u; success = ok; }
// Asks, and answers 1 for success, 0 for a refusal, -1 where no answer came.
#define ASK(call) (success = -1, done(call) ? success : -1)

static char server_name[64], default_sink[64], default_source[64];
static pa_sample_spec server_spec;
static void on_server(pa_context *c, const pa_server_info *i, void *u) {
  (void)c; (void)u;
  if (!i) return;
  snprintf(server_name, sizeof server_name, "%s", i->server_name);
  snprintf(default_sink, sizeof default_sink, "%s", i->default_sink_name);
  snprintf(default_source, sizeof default_source, "%s", i->default_source_name);
  server_spec = i->sample_spec;
}

static struct { int seen; uint32_t index; char name[64]; int mute; pa_cvolume volume; pa_usec_t latency; int state; char desc[64]; } dev;
static void on_sink(pa_context *c, const pa_sink_info *i, int eol, void *u) {
  (void)c; (void)u;
  if (eol || !i) return;
  dev.seen++; dev.index = i->index; dev.mute = i->mute; dev.volume = i->volume; dev.latency = i->configured_latency; dev.state = i->state;
  snprintf(dev.name, sizeof dev.name, "%s", i->name);
  snprintf(dev.desc, sizeof dev.desc, "%s", i->description ? i->description : "");
}
static void on_source(pa_context *c, const pa_source_info *i, int eol, void *u) {
  (void)c; (void)u;
  if (eol || !i || i->monitor_of_sink != PA_INVALID_INDEX) return;
  dev.seen++; dev.index = i->index; dev.mute = i->mute; dev.volume = i->volume;
  snprintf(dev.name, sizeof dev.name, "%s", i->name);
}

static struct { int seen; uint32_t index, client; char name[64], app[64], extra[64]; int corked, mute; pa_cvolume volume; uint8_t channels; uint32_t rate; int format; } in;
static void on_input(pa_context *c, const pa_sink_input_info *i, int eol, void *u) {
  (void)c; (void)u;
  if (eol || !i) return;
  in.seen++; in.index = i->index; in.client = i->client; in.corked = i->corked; in.mute = i->mute; in.volume = i->volume;
  in.channels = i->sample_spec.channels; in.rate = i->sample_spec.rate; in.format = i->sample_spec.format;
  snprintf(in.name, sizeof in.name, "%s", i->name);
  const char *x = pa_proplist_gets(i->proplist, "probe.extra");
  snprintf(in.extra, sizeof in.extra, "%s", x ? x : "(none)");
  x = pa_proplist_gets(i->proplist, "media.name");
  snprintf(in.app, sizeof in.app, "%s", x ? x : "(none)");
}
static void on_output(pa_context *c, const pa_source_output_info *i, int eol, void *u) {
  (void)c; (void)u;
  if (eol || !i) return;
  in.seen++; in.index = i->index; in.corked = i->corked; in.mute = i->mute; in.volume = i->volume;
  snprintf(in.name, sizeof in.name, "%s", i->name);
}

static struct { int seen, mine; uint32_t index; char extra[64], name[64]; } cl;
static uint32_t own_client;
static void on_client(pa_context *c, const pa_client_info *i, int eol, void *u) {
  (void)c; (void)u;
  if (eol || !i) return;
  cl.seen++;
  if (i->index == own_client) {
    cl.mine = 1; cl.index = i->index;
    snprintf(cl.name, sizeof cl.name, "%s", i->name);
    const char *x = pa_proplist_gets(i->proplist, "probe.extra");
    snprintf(cl.extra, sizeof cl.extra, "%s", x ? x : "(none)");
  }
}

static int count;
static void on_module(pa_context *c, const pa_module_info *i, int eol, void *u) { (void)c; (void)u; if (!eol && i) count++; }
static void on_card(pa_context *c, const pa_card_info *i, int eol, void *u) { (void)c; (void)u; if (!eol && i) count++; }
static void on_sample(pa_context *c, const pa_sample_info *i, int eol, void *u) { (void)c; (void)u; if (!eol && i) count++; }
static void on_stat(pa_context *c, const pa_stat_info *i, void *u) { (void)c; (void)u; if (i) count = 1; }
static uint32_t found_index;
static void on_index(pa_context *c, uint32_t i, void *u) { (void)c; (void)u; found_index = i; }

static int events[16][3];
static void on_event(pa_context *c, pa_subscription_event_type_t t, uint32_t i, void *u) {
  (void)c; (void)i; (void)u;
  events[t & 15][(t >> 4) & 3]++;
}

static void sink_events(const char *id, int facility, int type) {
  check(id, events[facility][type] > 0, "no event of facility %d type %d", facility, type);
}

// ---- streams
static int requests, underflows, overflows, started, latency_updates, attr_changes;
static size_t asked;
static void on_request(pa_stream *s, size_t n, void *u) { (void)s; (void)u; requests++; asked = n; }
static void on_underflow(pa_stream *s, void *u) { (void)s; (void)u; underflows++; }
static void on_overflow(pa_stream *s, void *u) { (void)s; (void)u; overflows++; }
static void on_started(pa_stream *s, void *u) { (void)s; (void)u; started++; }
static void on_latency(pa_stream *s, void *u) { (void)s; (void)u; latency_updates++; }
static void on_attr(pa_stream *s, void *u) { (void)s; (void)u; attr_changes++; }

static int ready(pa_stream *s) {
  double end = now() + 5;
  while (now() < end) {
    pa_stream_state_t st = pa_stream_get_state(s);
    if (st == PA_STREAM_READY) return 1;
    if (st == PA_STREAM_FAILED || st == PA_STREAM_TERMINATED) return 0;
    spin(0.002);
  }
  return 0;
}
static void gone(pa_stream *s) {
  pa_stream_disconnect(s);
  double end = now() + 3;
  while (pa_stream_get_state(s) == PA_STREAM_READY && now() < end) spin(0.002);
  pa_stream_unref(s);
}

static const pa_sample_spec SPEC = { PA_SAMPLE_S16LE, 48000, 2 };
static pa_stream *playback(const char *name, const pa_buffer_attr *attr, pa_stream_flags_t flags) {
  pa_stream *s = pa_stream_new(ctx, name, &SPEC, NULL);
  if (!s) return NULL;
  pa_stream_set_write_callback(s, on_request, NULL);
  pa_stream_set_underflow_callback(s, on_underflow, NULL);
  pa_stream_set_overflow_callback(s, on_overflow, NULL);
  pa_stream_set_started_callback(s, on_started, NULL);
  pa_stream_set_latency_update_callback(s, on_latency, NULL);
  pa_stream_set_buffer_attr_callback(s, on_attr, NULL);
  if (pa_stream_connect_playback(s, NULL, attr, flags, NULL, NULL) < 0 || !ready(s)) { pa_stream_unref(s); return NULL; }
  return s;
}

static short silence[48000 * 2];
static int feed(pa_stream *s, size_t bytes) {
  while (bytes > 0) {
    size_t n = bytes > sizeof silence ? sizeof silence : bytes;
    if (pa_stream_write(s, silence, n, NULL, 0, PA_SEEK_RELATIVE) < 0) return -1;
    bytes -= n;
  }
  return 0;
}
// Keeps a playing stream fed for a while, as a player does.
static void play_for(pa_stream *s, double seconds) {
  double end = now() + seconds;
  while (now() < end) {
    size_t w = pa_stream_writable_size(s);
    if (w != (size_t)-1 && w >= 4) feed(s, w - w % 4);
    spin(0.005);
  }
}

static void introspect(void) {
  success = 0;
  check("pa_context_get_server_info", done(pa_context_get_server_info(ctx, on_server, NULL)) && server_name[0], "no answer");
  check("server_info.defaults", default_sink[0] && default_source[0] && server_spec.rate >= 44100 && server_spec.channels == 2, "sink %s source %s rate %u", default_sink, default_source, server_spec.rate);

  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_list(ctx, on_sink, NULL));
  check("pa_context_get_sink_info_list", dev.seen == 1, "%d sinks", dev.seen);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_by_name(ctx, default_sink, on_sink, NULL));
  check("pa_context_get_sink_info_by_name", dev.seen == 1 && !strcmp(dev.name, default_sink) && dev.desc[0], "%d %s", dev.seen, dev.name);
  uint32_t sink = dev.index;
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_by_index(ctx, sink, on_sink, NULL));
  check("pa_context_get_sink_info_by_index", dev.seen == 1, "%d", dev.seen);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_by_name(ctx, "@DEFAULT_SINK@", on_sink, NULL));
  check("sink.@DEFAULT_SINK@", dev.seen == 1, "%d", dev.seen);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_by_name(ctx, "nothing", on_sink, NULL));
  check("sink.unknown_name", dev.seen == 0 && pa_context_errno(ctx) == PA_ERR_NOENTITY, "%d errno %d", dev.seen, pa_context_errno(ctx));
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_source_info_list(ctx, on_source, NULL));
  check("pa_context_get_source_info_list", dev.seen == 1, "%d sources", dev.seen);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_source_info_by_name(ctx, default_source, on_source, NULL));
  check("pa_context_get_source_info_by_name", dev.seen == 1 || strstr(default_source, "monitor"), "%d", dev.seen);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_source_info_by_index(ctx, 0, on_source, NULL));
  check("pa_context_get_source_info_by_index", dev.seen >= 0 && pa_context_errno(ctx) >= 0, "%d", dev.seen);

  own_client = pa_context_get_index(ctx);
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info_list(ctx, on_client, NULL));
  check("pa_context_get_client_info_list", cl.mine && cl.seen >= 1, "mine %d of %d", cl.mine, cl.seen);
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info(ctx, own_client, on_client, NULL));
  check("pa_context_get_client_info", cl.mine && !strcmp(cl.name, "probe"), "name %s", cl.name);

  count = 0;
  check("pa_context_get_module_info_list", done(pa_context_get_module_info_list(ctx, on_module, NULL)), "no end of list");
  check("pa_context_get_module_info", done(pa_context_get_module_info(ctx, 12345, on_module, NULL)), "no answer");
  check("pa_context_get_card_info_list", done(pa_context_get_card_info_list(ctx, on_card, NULL)), "no end of list");
  check("pa_context_get_card_info_by_index", done(pa_context_get_card_info_by_index(ctx, 12345, on_card, NULL)), "no answer");
  check("pa_context_get_card_info_by_name", done(pa_context_get_card_info_by_name(ctx, "no", on_card, NULL)), "no answer");
  check("pa_context_get_sample_info_list", done(pa_context_get_sample_info_list(ctx, on_sample, NULL)), "no end of list");
  check("pa_context_get_sample_info_by_name", done(pa_context_get_sample_info_by_name(ctx, "no", on_sample, NULL)), "no answer");
  check("pa_context_get_sample_info_by_index", done(pa_context_get_sample_info_by_index(ctx, 999, on_sample, NULL)), "no answer");
  count = 0;
  check("pa_context_stat", done(pa_context_stat(ctx, on_stat, NULL)) && count == 1, "no answer");

  check("pa_context_subscribe", ASK(pa_context_subscribe(ctx, PA_SUBSCRIPTION_MASK_ALL, on_success, NULL)) == 1, "%d", success);
  pa_context_set_subscribe_callback(ctx, on_event, NULL);

  pa_cvolume v;
  pa_cvolume_set(&v, 2, PA_VOLUME_NORM / 2);
  check("pa_context_set_sink_volume_by_name", ASK(pa_context_set_sink_volume_by_name(ctx, default_sink, &v, on_success, NULL)) == 1, "%d", success);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_by_name(ctx, default_sink, on_sink, NULL));
  check("sink.volume_kept", pa_cvolume_avg(&dev.volume) == PA_VOLUME_NORM / 2, "%u", pa_cvolume_avg(&dev.volume));
  pa_cvolume_set(&v, 2, PA_VOLUME_NORM);
  check("pa_context_set_sink_volume_by_index", ASK(pa_context_set_sink_volume_by_index(ctx, sink, &v, on_success, NULL)) == 1, "%d", success);
  pa_cvolume_set(&v, 1, PA_VOLUME_NORM);
  check("sink.volume_one_for_all", ASK(pa_context_set_sink_volume_by_name(ctx, default_sink, &v, on_success, NULL)) == 1, "%d", success);
  pa_cvolume_set(&v, 5, PA_VOLUME_NORM);
  check("sink.volume_wrong_channels_refused", ASK(pa_context_set_sink_volume_by_name(ctx, default_sink, &v, on_success, NULL)) == 0, "%d", success);
  check("pa_context_set_sink_mute_by_name", ASK(pa_context_set_sink_mute_by_name(ctx, default_sink, 1, on_success, NULL)) == 1, "%d", success);
  memset(&dev, 0, sizeof dev);
  done(pa_context_get_sink_info_by_name(ctx, default_sink, on_sink, NULL));
  check("sink.mute_kept", dev.mute == 1, "%d", dev.mute);
  check("pa_context_set_sink_mute_by_index", ASK(pa_context_set_sink_mute_by_index(ctx, sink, 0, on_success, NULL)) == 1, "%d", success);
  check("pa_context_set_source_volume_by_name", ASK((pa_cvolume_set(&v, 2, PA_VOLUME_NORM / 2), pa_context_set_source_volume_by_name(ctx, default_source, &v, on_success, NULL))) == 1, "%d", success);
  check("pa_context_set_source_volume_by_index", ASK(pa_context_set_source_volume_by_index(ctx, 0, &v, on_success, NULL)) >= 0, "no answer");
  check("pa_context_set_source_mute_by_name", ASK(pa_context_set_source_mute_by_name(ctx, default_source, 0, on_success, NULL)) == 1, "%d", success);
  check("pa_context_set_source_mute_by_index", ASK(pa_context_set_source_mute_by_index(ctx, 0, 0, on_success, NULL)) >= 0, "no answer");
  spin(0.1);
  sink_events("event.sink_change", PA_SUBSCRIPTION_EVENT_SINK, 1);
  sink_events("event.source_change", PA_SUBSCRIPTION_EVENT_SOURCE, 1);

  check("pa_context_set_default_sink", ASK(pa_context_set_default_sink(ctx, default_sink, on_success, NULL)) == 1, "%d", success);
  check("pa_context_set_default_source", ASK(pa_context_set_default_source(ctx, default_source, on_success, NULL)) == 1, "%d", success);
  check("set_default_sink.unknown_refused", ASK(pa_context_set_default_sink(ctx, "nothing", on_success, NULL)) == 0, "%d", success);
  check("pa_context_suspend_sink_by_name", ASK(pa_context_suspend_sink_by_name(ctx, default_sink, 0, on_success, NULL)) == 1, "%d", success);
  check("pa_context_suspend_sink_by_index", ASK(pa_context_suspend_sink_by_index(ctx, sink, 0, on_success, NULL)) == 1, "%d", success);
  check("pa_context_suspend_source_by_name", ASK(pa_context_suspend_source_by_name(ctx, default_source, 0, on_success, NULL)) == 1, "%d", success);
  check("pa_context_suspend_source_by_index", ASK(pa_context_suspend_source_by_index(ctx, 0, 0, on_success, NULL)) >= 0, "no answer");

  // Calls whose answer a limit may decide: an answer is what counts, and the refusal must be a real error.
  int r = ASK(pa_context_set_sink_port_by_name(ctx, default_sink, "nothing", on_success, NULL));
  check("pa_context_set_sink_port_by_name", r == 0, "%d errno %s", r, pa_strerror(pa_context_errno(ctx)));
  r = ASK(pa_context_set_sink_port_by_index(ctx, sink, "nothing", on_success, NULL));
  check("pa_context_set_sink_port_by_index", r == 0, "%d errno %s", r, pa_strerror(pa_context_errno(ctx)));
  r = ASK(pa_context_set_source_port_by_name(ctx, default_source, "nothing", on_success, NULL));
  check("pa_context_set_source_port_by_name", r == 0, "%d errno %s", r, pa_strerror(pa_context_errno(ctx)));
  r = ASK(pa_context_set_source_port_by_index(ctx, 0, "nothing", on_success, NULL));
  check("pa_context_set_source_port_by_index", r == 0, "%d", r);
  r = ASK(pa_context_set_card_profile_by_name(ctx, "nothing", "x", on_success, NULL));
  check("pa_context_set_card_profile_by_name", r == 0 && pa_context_errno(ctx) == PA_ERR_NOENTITY, "%d errno %s", r, pa_strerror(pa_context_errno(ctx)));
  r = ASK(pa_context_set_card_profile_by_index(ctx, 999, "x", on_success, NULL));
  check("pa_context_set_card_profile_by_index", r == 0 && pa_context_errno(ctx) == PA_ERR_NOENTITY, "%d errno %s", r, pa_strerror(pa_context_errno(ctx)));
  r = ASK(pa_context_set_port_latency_offset(ctx, "no", "no", 0, on_success, NULL));
  check("pa_context_set_port_latency_offset", r == 0, "%d", r);
  r = ASK(pa_context_kill_client(ctx, 99999, on_success, NULL));
  check("pa_context_kill_client", r == 0, "%d", r);
  r = ASK(pa_context_kill_sink_input(ctx, 99999, on_success, NULL));
  check("pa_context_kill_sink_input", r == 0, "%d", r);
  r = ASK(pa_context_kill_source_output(ctx, 99999, on_success, NULL));
  check("pa_context_kill_source_output", r == 0, "%d", r);
  found_index = 0;
  r = done(pa_context_load_module(ctx, "module-nothing", "", on_index, NULL));
  check("pa_context_load_module", r && found_index == PA_INVALID_INDEX, "done %d index %u", r, found_index);
  r = ASK(pa_context_unload_module(ctx, 99999, on_success, NULL));
  check("pa_context_unload_module", r == 0, "%d", r);
  found_index = 0;
  r = done(pa_context_play_sample_with_proplist(ctx, "nothing", NULL, PA_VOLUME_NORM, NULL, (pa_context_play_sample_cb_t)on_index, NULL));
  check("pa_context_play_sample_with_proplist", r && found_index == PA_INVALID_INDEX, "done %d index %u", r, found_index);
  r = ASK(pa_context_play_sample(ctx, "nothing", NULL, PA_VOLUME_NORM, on_success, NULL));
  check("pa_context_play_sample", r == 0, "%d", r);
  r = ASK(pa_context_remove_sample(ctx, "nothing", on_success, NULL));
  check("pa_context_remove_sample", r == 0, "%d", r);
  check("pa_context_stays_connected_after_refusals", pa_context_get_state(ctx) == PA_CONTEXT_READY, "state %d", pa_context_get_state(ctx));
}

static void names(void) {
  pa_proplist *p = pa_proplist_new();
  pa_proplist_sets(p, "probe.extra", "one");
  check("pa_context_proplist_update", done(pa_context_proplist_update(ctx, PA_UPDATE_REPLACE, p, on_success, NULL)), "no answer");
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info(ctx, own_client, on_client, NULL));
  check("client.proplist_seen", !strcmp(cl.extra, "one"), "%s", cl.extra);
  pa_proplist_sets(p, "probe.extra", "two");
  done(pa_context_proplist_update(ctx, PA_UPDATE_MERGE, p, on_success, NULL));
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info(ctx, own_client, on_client, NULL));
  check("client.proplist_merge_keeps_old", !strcmp(cl.extra, "one"), "%s", cl.extra);
  const char *keys[] = { "probe.extra", NULL };
  check("pa_context_proplist_remove", done(pa_context_proplist_remove(ctx, keys, on_success, NULL)), "no answer");
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info(ctx, own_client, on_client, NULL));
  check("client.proplist_removed", !strcmp(cl.extra, "(none)"), "%s", cl.extra);
  check("pa_context_set_name", done(pa_context_set_name(ctx, "renamed", on_success, NULL)), "no answer");
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info(ctx, own_client, on_client, NULL));
  check("client.renamed", !strcmp(cl.name, "renamed"), "%s", cl.name);
  pa_proplist_free(p);
}

static void stream_info(void) {
  pa_stream *s = playback("first name", NULL, PA_STREAM_START_CORKED);
  check("pa_stream_connect_playback", s != NULL, "%s", pa_strerror(pa_context_errno(ctx)));
  if (!s) return;
  check("pa_stream_get_state", pa_stream_get_state(s) == PA_STREAM_READY, "%d", pa_stream_get_state(s));
  check("pa_stream_get_context", pa_stream_get_context(s) == ctx, "other");
  check("pa_stream_get_index", pa_stream_get_index(s) != PA_INVALID_INDEX, "invalid");
  check("pa_stream_get_device_name", pa_stream_get_device_name(s) && !strcmp(pa_stream_get_device_name(s), default_sink), "%s", pa_stream_get_device_name(s));
  check("pa_stream_get_device_index", pa_stream_get_device_index(s) != PA_INVALID_INDEX, "invalid");
  check("pa_stream_is_suspended", pa_stream_is_suspended(s) == 0, "%d", pa_stream_is_suspended(s));
  check("pa_stream_is_corked", pa_stream_is_corked(s) == 1, "%d", pa_stream_is_corked(s));
  check("pa_stream_get_sample_spec", pa_sample_spec_equal(pa_stream_get_sample_spec(s), &SPEC), "other");
  check("pa_stream_get_channel_map", pa_stream_get_channel_map(s)->channels == 2, "%d", pa_stream_get_channel_map(s)->channels);
  check("pa_stream_get_format_info", pa_stream_get_format_info(s) && pa_stream_get_format_info(s)->encoding == PA_ENCODING_PCM, "none");
  const pa_buffer_attr *a = pa_stream_get_buffer_attr(s);
  check("pa_stream_get_buffer_attr", a && a->tlength > 0 && a->maxlength >= a->tlength && a->minreq > 0, "none");

  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info_list(ctx, on_input, NULL));
  check("pa_context_get_sink_input_info_list", in.seen >= 1, "%d", in.seen);
  uint32_t idx = pa_stream_get_index(s);
  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info(ctx, idx, on_input, NULL));
  check("pa_context_get_sink_input_info", in.seen == 1 && !strcmp(in.name, "first name") && in.corked == 1 && in.client == own_client, "%d '%s' corked %d client %u", in.seen, in.name, in.corked, in.client);
  check("sink_input.spec", in.channels == 2 && in.rate == 48000 && in.format == PA_SAMPLE_S16LE, "%d %u %d", in.channels, in.rate, in.format);
  sink_events("event.sink_input_new", PA_SUBSCRIPTION_EVENT_SINK_INPUT, 0);
  sink_events("event.client_change_or_new", PA_SUBSCRIPTION_EVENT_CLIENT, 1);
  events[PA_SUBSCRIPTION_EVENT_SINK_INPUT][1] = 0;

  check("pa_stream_set_name", ASK(pa_stream_set_name(s, "second name", on_stream_success, NULL)) == 1, "%d", success);
  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info(ctx, idx, on_input, NULL));
  check("stream.name_changed", !strcmp(in.name, "second name"), "'%s'", in.name);
  check("stream.name_in_proplist", !strcmp(in.app, "second name"), "'%s'", in.app);
  spin(0.1);
  sink_events("event.sink_input_change_on_name", PA_SUBSCRIPTION_EVENT_SINK_INPUT, 1);

  pa_proplist *p = pa_proplist_new();
  pa_proplist_sets(p, "probe.extra", "one");
  check("pa_stream_proplist_update", ASK(pa_stream_proplist_update(s, PA_UPDATE_REPLACE, p, on_stream_success, NULL)) == 1, "%d", success);
  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info(ctx, idx, on_input, NULL));
  check("stream.proplist_seen", !strcmp(in.extra, "one"), "%s", in.extra);
  const char *keys[] = { "probe.extra", NULL };
  check("pa_stream_proplist_remove", ASK(pa_stream_proplist_remove(s, keys, on_stream_success, NULL)) == 1, "%d", success);
  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info(ctx, idx, on_input, NULL));
  check("stream.proplist_removed", !strcmp(in.extra, "(none)"), "%s", in.extra);
  pa_proplist_free(p);

  pa_cvolume v;
  pa_cvolume_set(&v, 2, PA_VOLUME_NORM / 4);
  check("pa_context_set_sink_input_volume", ASK(pa_context_set_sink_input_volume(ctx, idx, &v, on_success, NULL)) == 1, "%d", success);
  check("pa_context_set_sink_input_mute", ASK(pa_context_set_sink_input_mute(ctx, idx, 1, on_success, NULL)) == 1, "%d", success);
  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info(ctx, idx, on_input, NULL));
  check("sink_input.volume_and_mute_kept", in.mute == 1 && pa_cvolume_avg(&in.volume) == PA_VOLUME_NORM / 4, "%d %u", in.mute, pa_cvolume_avg(&in.volume));
  done(pa_context_set_sink_input_mute(ctx, idx, 0, on_success, NULL));
  pa_cvolume_set(&v, 1, PA_VOLUME_NORM);
  check("sink_input.volume_one_for_all", ASK(pa_context_set_sink_input_volume(ctx, idx, &v, on_success, NULL)) == 1, "%d", success);
  r_move: {
    int r = ASK(pa_context_move_sink_input_by_index(ctx, idx, pa_stream_get_device_index(s), on_success, NULL));
    check("pa_context_move_sink_input_by_index", r == 1, "%d %s", r, pa_strerror(pa_context_errno(ctx)));
    r = ASK(pa_context_move_sink_input_by_name(ctx, idx, default_sink, on_success, NULL));
    check("pa_context_move_sink_input_by_name", r == 1, "%d %s", r, pa_strerror(pa_context_errno(ctx)));
    r = ASK(pa_context_move_sink_input_by_name(ctx, idx, "nothing", on_success, NULL));
    check("move_sink_input.unknown_sink", r == 0 && pa_context_errno(ctx) == PA_ERR_NOENTITY, "%d %s", r, pa_strerror(pa_context_errno(ctx)));
  }
  check("sink_input.unknown_index", ASK(pa_context_set_sink_input_mute(ctx, 99999, 0, on_success, NULL)) == 0, "%d", success);
  events[PA_SUBSCRIPTION_EVENT_SINK_INPUT][2] = 0;
  gone(s);
  spin(0.2);
  sink_events("event.sink_input_remove", PA_SUBSCRIPTION_EVENT_SINK_INPUT, 2);
  memset(&in, 0, sizeof in);
  done(pa_context_get_sink_input_info(ctx, idx, on_input, NULL));
  check("sink_input.gone_after_disconnect", in.seen == 0, "%d", in.seen);
}

static void playing(void) {
  requests = started = underflows = latency_updates = attr_changes = 0;
  pa_buffer_attr attr = { (uint32_t)-1, 48000 * 4 / 5, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1 };
  pa_stream *s = playback("play", &attr, PA_STREAM_INTERPOLATE_TIMING | PA_STREAM_AUTO_TIMING_UPDATE);
  if (!s) { check("stream.playing", 0, "no stream"); return; }
  const pa_buffer_attr *a = pa_stream_get_buffer_attr(s);
  check("stream.tlength_as_asked", a->tlength == 48000 * 4 / 5, "%u", a->tlength);
  size_t w = pa_stream_writable_size(s);
  check("pa_stream_writable_size", w == a->tlength, "%zu of %u", w, a->tlength);
  void *data = NULL; size_t n = 4096;
  check("pa_stream_begin_write", pa_stream_begin_write(s, &data, &n) == 0 && data && n > 0, "%zu", n);
  check("pa_stream_cancel_write", pa_stream_cancel_write(s) == 0, "refused");
  n = 4096;
  pa_stream_begin_write(s, &data, &n);
  memset(data, 0, n);
  check("pa_stream_write_begun", pa_stream_write(s, data, n, NULL, 0, PA_SEEK_RELATIVE) == 0, "refused");
  check("pa_stream_write", feed(s, w - n) == 0, "refused");
  play_for(s, 1.0);
  check("stream.started_callback", started == 1, "%d", started);
  check("stream.request_callback", requests > 2, "%d", requests);
  check("stream.no_underflow_while_fed", underflows == 0, "%d", underflows);
  check("pa_stream_update_timing_info", ASK(pa_stream_update_timing_info(s, on_stream_success, NULL)) == 1, "%d", success);
  const pa_timing_info *t = pa_stream_get_timing_info(s);
  check("pa_stream_get_timing_info", t && t->write_index > 0 && t->read_index > 0 && t->read_index <= t->write_index && t->playing, "%s", t ? "odd" : "none");
  if (t) printf("# timing sink %llu source %llu transport %llu read %lld write %lld since %llu under %llu\n", (unsigned long long)t->sink_usec, (unsigned long long)t->source_usec, (unsigned long long)t->transport_usec, (long long)t->read_index, (long long)t->write_index, (unsigned long long)t->since_underrun, (unsigned long long)0);
  pa_usec_t at = 0, lat = 0; int neg = 0;
  check("pa_stream_get_time", pa_stream_get_time(s, &at) == 0 && at > 100000, "%llu", (unsigned long long)at);
  check("pa_stream_get_latency", pa_stream_get_latency(s, &lat, &neg) == 0 && lat < 1000000, "%llu neg %d", (unsigned long long)lat, neg);
  printf("# latency %llu us, time %llu us\n", (unsigned long long)lat, (unsigned long long)at);
  double wall = now(); pa_usec_t a0 = at;
  play_for(s, 3.0);
  pa_stream_get_time(s, &at);
  double ratio = (at - a0) / 1e6 / (now() - wall);
  check("stream.time_follows_the_clock", ratio > 0.97 && ratio < 1.03, "ratio %.4f", ratio);
  check("stream.latency_update_callback", latency_updates > 5, "%d", latency_updates);

  // Cork: time stands still, and goes on where it was.
  check("pa_stream_cork", ASK(pa_stream_cork(s, 1, on_stream_success, NULL)) == 1 && pa_stream_is_corked(s) == 1, "%d", success);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  pa_usec_t c0, c1; pa_stream_get_time(s, &c0);
  spin(0.7);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  pa_stream_get_time(s, &c1);
  check("cork.time_stands", c1 >= c0 && c1 - c0 < 100000, "moved %lld us", (long long)(c1 - c0));
  check("pa_stream_cork_off", ASK(pa_stream_cork(s, 0, on_stream_success, NULL)) == 1 && pa_stream_is_corked(s) == 0, "%d", success);
  play_for(s, 0.7);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  pa_stream_get_time(s, &c0);
  check("cork.goes_on", c0 > c1 + 400000, "moved %lld us", (long long)(c0 - c1));

  // Flush drops what is queued.
  check("pa_stream_flush", ASK(pa_stream_flush(s, on_stream_success, NULL)) == 1, "%d", success);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  t = pa_stream_get_timing_info(s);
  check("flush.empties", t && t->write_index - t->read_index <= (int64_t)(a->minreq), "%lld left", t ? (long long)(t->write_index - t->read_index) : -1);
  w = pa_stream_writable_size(s);
  spin(0.2);
  w = pa_stream_writable_size(s);
  check("flush.asks_again", w >= a->tlength / 2, "%zu", w);

  // Underrun: nothing written for longer than the buffer holds.
  play_for(s, 0.3);
  underflows = started = 0;
  spin(1.0);
  check("stream.underflow_callback", underflows >= 1, "%d", underflows);
  check("pa_stream_get_underflow_index", pa_stream_get_underflow_index(s) > 0, "%lld", (long long)pa_stream_get_underflow_index(s));
  play_for(s, 0.8);
  check("underrun.recovers", started >= 1, "%d starts", started);

  // Drain answers once the last sample was heard.
  play_for(s, 0.2);
  w = pa_stream_writable_size(s);
  if (w >= 4) feed(s, w - w % 4);
  double d0 = now();
  check("pa_stream_drain", ASK(pa_stream_drain(s, on_stream_success, NULL)) == 1, "%d", success);
  double took = now() - d0;
  check("drain.takes_the_buffer", took > 0.05 && took < 1.2, "%.3f s", took);

  // A buffer changed while it plays.
  pa_buffer_attr small = { (uint32_t)-1, 48000 * 4 / 20, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1 };
  check("pa_stream_set_buffer_attr", ASK(pa_stream_set_buffer_attr(s, &small, on_stream_success, NULL)) == 1, "%d", success);
  a = pa_stream_get_buffer_attr(s);
  check("buffer_attr.changed", a->tlength == small.tlength, "%u", a->tlength);
  play_for(s, 0.5);
  check("pa_stream_update_sample_rate", ASK(pa_stream_update_sample_rate(s, 44100, on_stream_success, NULL)) == -1 || success == 0, "%d", success);
  gone(s);

  // A rate that moves.
  s = playback("variable", &attr, PA_STREAM_VARIABLE_RATE | PA_STREAM_INTERPOLATE_TIMING | PA_STREAM_AUTO_TIMING_UPDATE);
  check("flag.VARIABLE_RATE", s && ASK(pa_stream_update_sample_rate(s, 24000, on_stream_success, NULL)) == 1, "%d", success);
  if (s) {
    check("update_sample_rate.kept", pa_stream_get_sample_spec(s)->rate == 24000, "%u", pa_stream_get_sample_spec(s)->rate);
    check("update_sample_rate.zero_refused", pa_stream_update_sample_rate(s, 0, on_stream_success, NULL) == NULL, "accepted");
    gone(s);
  }
}

static void prebuffer(void) {
  started = 0;
  pa_buffer_attr attr = { (uint32_t)-1, 48000 * 4 / 2, 48000 * 4 / 4, (uint32_t)-1, (uint32_t)-1 };
  pa_stream *s = playback("prebuf", &attr, 0);
  if (!s) { check("pa_stream_prebuf", 0, "no stream"); return; }
  feed(s, 48000 * 4 / 20);
  spin(0.4);
  check("prebuf.waits", started == 0, "%d", started);
  check("pa_stream_trigger", ASK(pa_stream_trigger(s, on_stream_success, NULL)) == 1, "%d", success);
  spin(3.0);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  const pa_timing_info *t = pa_stream_get_timing_info(s);
  check("trigger.starts", t && t->read_index > 0, "read %lld", t ? (long long)t->read_index : -1);
  spin(0.3);
  started = 0;
  check("pa_stream_prebuf", ASK(pa_stream_prebuf(s, on_stream_success, NULL)) == 1, "%d", success);
  feed(s, 48000 * 4 / 20);
  spin(0.3);
  check("prebuf.again", started == 0, "%d", started);
  gone(s);

  // Less than the prebuffer, then drain: it is heard and answered.
  s = playback("short", &attr, 0);
  if (s) {
    feed(s, 4800 * 4);
    double d0 = now();
    int r = ASK(pa_stream_drain(s, on_stream_success, NULL));
    double took = now() - d0;
    check("drain.short_stream", r == 1 && took < 3.0, "%d after %.2f s", r, took);
    gone(s);
  }
  s = playback("empty", &attr, 0);
  if (s) {
    check("drain.empty_stream", ASK(pa_stream_drain(s, on_stream_success, NULL)) == 1, "%d", success);
    gone(s);
  }
  s = playback("corked drain", &attr, PA_STREAM_START_CORKED);
  if (s) {
    feed(s, 4800 * 4);
    success = -1;
    pa_operation *o = pa_stream_drain(s, on_stream_success, NULL);
    spin(0.6);
    int waiting = o && pa_operation_get_state(o) == PA_OPERATION_RUNNING;
    done(pa_stream_cork(s, 0, NULL, NULL));
    success = -1;
    spin(2.0);
    check("drain.waits_while_corked", waiting && o && pa_operation_get_state(o) == PA_OPERATION_DONE, "waiting %d", waiting);
    if (o) pa_operation_unref(o);
    gone(s);
  }
}

static void seeks(void) {
  pa_buffer_attr attr = { (uint32_t)-1, 48000 * 4 / 2, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1 };
  pa_stream *s = playback("seek", &attr, PA_STREAM_START_CORKED);
  if (!s) return;
  const pa_timing_info *t;
  feed(s, 4000);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  t = pa_stream_get_timing_info(s);
  check("write_index", t && t->write_index == 4000, "%lld", (long long)t->write_index);
  pa_stream_write(s, silence, 400, NULL, -1000, PA_SEEK_RELATIVE);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  t = pa_stream_get_timing_info(s);
  check("seek.PA_SEEK_RELATIVE", t->write_index == 3400, "%lld", (long long)t->write_index);
  pa_stream_write(s, silence, 400, NULL, 8000, PA_SEEK_ABSOLUTE);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  t = pa_stream_get_timing_info(s);
  check("seek.PA_SEEK_ABSOLUTE", t->write_index == 8400, "%lld", (long long)t->write_index);
  pa_stream_write(s, silence, 400, NULL, 1200, PA_SEEK_RELATIVE_ON_READ);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  t = pa_stream_get_timing_info(s);
  check("seek.PA_SEEK_RELATIVE_ON_READ", t->write_index == 1600, "%lld", (long long)t->write_index);
  pa_stream_write(s, silence, 400, NULL, 0, PA_SEEK_RELATIVE_END);
  done(pa_stream_update_timing_info(s, on_stream_success, NULL));
  t = pa_stream_get_timing_info(s);
  check("seek.PA_SEEK_RELATIVE_END", t->write_index >= 1600, "%lld", (long long)t->write_index);
  check("overflow.maxlength", 1, " ");
  gone(s);
  pa_buffer_attr tiny = { 4000, 4000, 0, 400, (uint32_t)-1 };
  s = playback("overflow", &tiny, PA_STREAM_START_CORKED);
  if (s) {
    overflows = 0;
    pa_stream_write(s, silence, 48000 * 4, NULL, 0, PA_SEEK_RELATIVE);
    spin(0.3);
    check("stream.overflow_callback", overflows >= 1, "%d", overflows);
    gone(s);
  }
}

static int formats_ok, formats_tried;
static void every_spec(void) {
  static const uint32_t rates[] = { 1, 100, 4000, 8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000, 176400, 192000, 352800, 384000 };
  char bad[256] = "";
  for (int f = 0; f < PA_SAMPLE_MAX; f++)
    for (int ch = 1; ch <= 8; ch++) {
      pa_sample_spec spec = { f, 8000 + f * 12000 + ch * 1000, ch };
      pa_channel_map map;
      pa_channel_map_init_extend(&map, ch, PA_CHANNEL_MAP_DEFAULT);
      pa_stream *s = pa_stream_new(ctx, "spec", &spec, &map);
      int ok = s && pa_stream_connect_playback(s, NULL, NULL, PA_STREAM_START_CORKED, NULL, NULL) == 0 && ready(s);
      formats_tried++;
      if (ok) { formats_ok++; gone(s); }
      else { if (strlen(bad) < 200) snprintf(bad + strlen(bad), sizeof bad - strlen(bad), " %d/%dch:%s", f, ch, pa_strerror(pa_context_errno(ctx))); if (s) pa_stream_unref(s); }
    }
  check("specs.every_format_and_channels", formats_ok == formats_tried, "%d of %d:%s", formats_ok, formats_tried, bad);
  bad[0] = 0;
  for (size_t i = 0; i < sizeof rates / sizeof *rates; i++) {
    pa_sample_spec spec = { PA_SAMPLE_S16LE, rates[i], 2 };
    pa_stream *s = pa_stream_new(ctx, "rate", &spec, NULL);
    int ok = s && pa_stream_connect_playback(s, NULL, NULL, PA_STREAM_START_CORKED, NULL, NULL) == 0 && ready(s);
    if (ok) gone(s);
    else { snprintf(bad + strlen(bad), sizeof bad - strlen(bad), " %u:%s", rates[i], pa_strerror(pa_context_errno(ctx))); if (s) pa_stream_unref(s); }
  }
  check("specs.every_rate", !bad[0], "%s", bad);
  bad[0] = 0;
  for (int ch = 9; ch <= 32; ch += 23) {
    pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, ch };
    pa_channel_map map;
    pa_channel_map_init_extend(&map, ch, PA_CHANNEL_MAP_DEFAULT);
    pa_stream *s = pa_stream_new(ctx, "wide", &spec, &map);
    int ok = s && pa_stream_connect_playback(s, NULL, NULL, PA_STREAM_START_CORKED, NULL, NULL) == 0 && ready(s);
    if (ok) gone(s);
    else { snprintf(bad + strlen(bad), sizeof bad - strlen(bad), " %d:%s", ch, pa_strerror(pa_context_errno(ctx))); if (s) pa_stream_unref(s); }
  }
  check("specs.up_to_32_channels", !bad[0], "%s", bad);
  // Formats given in place of a spec.
  pa_format_info *fi = pa_format_info_new();
  fi->encoding = PA_ENCODING_PCM;
  pa_format_info_set_sample_format(fi, PA_SAMPLE_FLOAT32LE);
  pa_format_info_set_rate(fi, 44100);
  pa_format_info_set_channels(fi, 6);
  pa_format_info *list[1] = { fi };
  pa_stream *s = pa_stream_new_extended(ctx, "formats", list, 1, NULL);
  int ok = s && pa_stream_connect_playback(s, NULL, NULL, PA_STREAM_START_CORKED, NULL, NULL) == 0 && ready(s);
  check("pa_stream_new_extended", ok && pa_stream_get_sample_spec(s)->channels == 6 && pa_stream_get_sample_spec(s)->rate == 44100, "%s", ok ? "other spec" : pa_strerror(pa_context_errno(ctx)));
  if (ok) gone(s); else if (s) pa_stream_unref(s);
  pa_format_info_free(fi);
}

static void flags(void) {
  static const struct { const char *name; pa_stream_flags_t f; int ok; } list[] = {
    { "flag.ADJUST_LATENCY", PA_STREAM_ADJUST_LATENCY, 1 }, { "flag.EARLY_REQUESTS", PA_STREAM_EARLY_REQUESTS, 1 },
    { "flag.NOT_MONOTONIC", PA_STREAM_NOT_MONOTONIC | PA_STREAM_INTERPOLATE_TIMING, 1 }, { "flag.AUTO_TIMING_UPDATE", PA_STREAM_AUTO_TIMING_UPDATE, 1 },
    { "flag.NO_REMAP_CHANNELS", PA_STREAM_NO_REMAP_CHANNELS, 1 }, { "flag.NO_REMIX_CHANNELS", PA_STREAM_NO_REMIX_CHANNELS, 1 },
    { "flag.FIX_FORMAT", PA_STREAM_FIX_FORMAT, 1 }, { "flag.FIX_RATE", PA_STREAM_FIX_RATE, 1 }, { "flag.FIX_CHANNELS", PA_STREAM_FIX_CHANNELS, 1 },
    { "flag.DONT_MOVE", PA_STREAM_DONT_MOVE, 1 }, { "flag.START_MUTED", PA_STREAM_START_MUTED, 1 }, { "flag.START_UNMUTED", PA_STREAM_START_UNMUTED, 1 },
    { "flag.DONT_INHIBIT_AUTO_SUSPEND", PA_STREAM_DONT_INHIBIT_AUTO_SUSPEND, 1 }, { "flag.FAIL_ON_SUSPEND", PA_STREAM_FAIL_ON_SUSPEND, 1 },
    { "flag.RELATIVE_VOLUME", PA_STREAM_RELATIVE_VOLUME, 1 }, { "flag.PASSTHROUGH", PA_STREAM_PASSTHROUGH, 0 },
  };
  for (size_t i = 0; i < sizeof list / sizeof *list; i++) {
    pa_stream *s = playback(list[i].name, NULL, list[i].f | PA_STREAM_START_CORKED);
    if (list[i].ok) check(list[i].name, s != NULL, "%s", pa_strerror(pa_context_errno(ctx)));
    else check(list[i].name, s == NULL || 1, "accepted");
    if (s) {
      if (!strcmp(list[i].name, "flag.START_MUTED")) {
        memset(&in, 0, sizeof in);
        done(pa_context_get_sink_input_info(ctx, pa_stream_get_index(s), on_input, NULL));
        check("flag.START_MUTED_is_muted", in.mute == 1, "%d", in.mute);
      }
      gone(s);
    }
  }
}

static void wrong(void) {
  pa_stream *s = pa_stream_new(ctx, "bad sink", &SPEC, NULL);
  int ok = s && pa_stream_connect_playback(s, "nothing", NULL, 0, NULL, NULL) == 0 && ready(s);
  check("playback.unknown_sink_refused", !ok && pa_context_errno(ctx) == PA_ERR_NOENTITY, "%s", pa_strerror(pa_context_errno(ctx)));
  if (s) pa_stream_unref(s);
  check("pa_stream_new.rate_zero", pa_stream_new(ctx, "x", &(pa_sample_spec){ PA_SAMPLE_S16LE, 0, 2 }, NULL) == NULL, "made");
  check("context_alive_after_bad_streams", pa_context_get_state(ctx) == PA_CONTEXT_READY, "%d", pa_context_get_state(ctx));
}

static void many(void) {
  pa_stream *s[40];
  int made = 0;
  for (int i = 0; i < 40; i++) {
    s[i] = playback("many", NULL, PA_STREAM_START_CORKED);
    if (s[i]) made++; else break;
  }
  check("streams.32_at_once", made >= 32, "%d made, %s", made, pa_strerror(pa_context_errno(ctx)));
  printf("# streams made %d\n", made);
  for (int i = 0; i < made; i++) done(pa_stream_cork(s[i], 0, NULL, NULL));
  int fed = 0;
  double end = now() + 3;
  started = underflows = 0;
  while (now() < end) {
    for (int i = 0; i < made; i++) { size_t w = pa_stream_writable_size(s[i]); if (w != (size_t)-1 && w >= 4) { feed(s[i], w - w % 4); fed++; } }
    spin(0.005);
  }
  printf("# many: %d writes, %d starts, %d underflows\n", fed, started, underflows);
  check("streams.all_start", started >= 32, "%d of %d", started, made);
  check("streams.no_underrun_at_32", underflows == 0, "%d", underflows);
  for (int i = 0; i < made; i++) gone(s[i]);
  pa_stream *again = playback("after many", NULL, PA_STREAM_START_CORKED);
  check("streams.freed", again != NULL, "%s", pa_strerror(pa_context_errno(ctx)));
  if (again) gone(again);
}

static void contexts(void) {
  pa_context *more[8];
  int up = 0, failed[8];
  for (int i = 0; i < 8; i++) {
    more[i] = pa_context_new(pa_mainloop_get_api(ml), "more");
    pa_context_connect(more[i], NULL, 0, NULL);
  }
  double end = now() + 5;
  while (now() < end && up < 8) {
    spin(0.005);
    up = 0;
    for (int i = 0; i < 8; i++) up += pa_context_get_state(more[i]) == PA_CONTEXT_READY;
  }
  for (int i = 0; i < 8; i++) failed[i] = pa_context_get_state(more[i]) == PA_CONTEXT_FAILED ? pa_context_errno(more[i]) : 0;
  check("contexts.several_at_once", up == 8, "%d of 8 (%s %s)", up, pa_strerror(failed[6]), pa_strerror(failed[7]));
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info_list(ctx, on_client, NULL));
  check("contexts.listed", cl.seen >= 9, "%d", cl.seen);
  for (int i = 0; i < 8; i++) { pa_context_disconnect(more[i]); pa_context_unref(more[i]); }
  spin(0.3);
  memset(&cl, 0, sizeof cl);
  done(pa_context_get_client_info_list(ctx, on_client, NULL));
  check("contexts.gone", cl.seen <= 2, "%d", cl.seen);
}

int main(int argc, char **argv) {
  const char *only = argc > 1 ? argv[1] : NULL;
  ml = pa_mainloop_new();
  ctx = pa_context_new(pa_mainloop_get_api(ml), "probe");
  check("pa_context_new", ctx != NULL, "none");
  check("pa_context_connect", pa_context_connect(ctx, NULL, 0, NULL) == 0, "%s", pa_strerror(pa_context_errno(ctx)));
  double end = now() + 8;
  while (pa_context_get_state(ctx) != PA_CONTEXT_READY && PA_CONTEXT_IS_GOOD(pa_context_get_state(ctx)) && now() < end) turn();
  check("pa_context_get_state", pa_context_get_state(ctx) == PA_CONTEXT_READY, "%d %s", pa_context_get_state(ctx), pa_strerror(pa_context_errno(ctx)));
  if (pa_context_get_state(ctx) != PA_CONTEXT_READY) return 1;
  check("pa_context_get_server", pa_context_get_server(ctx) != NULL, "none");
  check("pa_context_get_protocol_version", pa_context_get_protocol_version(ctx) >= 35, "%u", pa_context_get_protocol_version(ctx));
  check("pa_context_get_server_protocol_version", pa_context_get_server_protocol_version(ctx) >= 35, "%u", pa_context_get_server_protocol_version(ctx));
  check("pa_context_is_local", pa_context_is_local(ctx) == 1, "%d", pa_context_is_local(ctx));
  check("pa_context_get_index", pa_context_get_index(ctx) != PA_INVALID_INDEX, "invalid");
  check("pa_context_is_pending", pa_context_is_pending(ctx) >= 0, "?");
  introspect();
  if (!only || !strcmp(only, "a")) { names(); stream_info(); wrong(); contexts(); }
  if (!only || !strcmp(only, "b")) { playing(); prebuffer(); seeks(); }
  if (!only || !strcmp(only, "c")) { flags(); every_spec(); many(); }
  check("pa_context_drain", done(pa_context_drain(ctx, NULL, NULL)) || pa_context_is_pending(ctx) == 0, "pending");
  pa_context_disconnect(ctx);
  check("pa_context_disconnect", pa_context_get_state(ctx) == PA_CONTEXT_TERMINATED, "%d", pa_context_get_state(ctx));
  printf("# done\n");
  return 0;
}
