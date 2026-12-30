// The PulseAudio calls the other probes leave out, as trace lines "k <function> <case> = <answer>" for diff_trace.py:
// recording through the asynchronous API, source outputs, the simple API, subscriptions, channel positions.
#include <pulse/pulseaudio.h>
#include <pulse/simple.h>
#include <pulse/error.h>
#include <unistd.h>
#include <stdio.h>
#include <string.h>
#include "common.h"
#define K(fn, c, fmt, ...) do { printf("k %s %s = " fmt "\n", fn, c, ##__VA_ARGS__); fflush(stdout); } while (0)
static pa_mainloop *ml;
static pa_context *c;
static int events[16], state_cb, stream_cb, latency_cb, read_cb, event_count;
static void spin(double s) { double t = now(); while (now() - t < s) { pa_mainloop_prepare(ml, 2000); pa_mainloop_poll(ml); pa_mainloop_dispatch(ml); } }
static int wait_op(pa_operation *o) { if (!o) return -1; double t = now(); while (pa_operation_get_state(o) == PA_OPERATION_RUNNING && now() - t < 3) pa_mainloop_iterate(ml, 1, NULL); int s = pa_operation_get_state(o); pa_operation_unref(o); return s == PA_OPERATION_DONE; }
static int ok_done = -9;
static void done_cb(pa_context *x, int success, void *u) { ok_done = success ? 1 : -pa_context_errno(x); (void)u; }
#define OP(fn, label, call) do { ok_done = -9; pa_operation *o_ = call; if (!o_) K(fn, label, "no operation: %s", pa_strerror(pa_context_errno(c))); else { wait_op(o_); K(fn, label, "%s", ok_done == 1 ? "ok" : ok_done == -9 ? "done" : pa_strerror(-ok_done)); } } while (0)
static int outputs; static uint32_t output_index; static char output_name[64];
static void so_cb(pa_context *x, const pa_source_output_info *i, int eol, void *u) { if (eol || !i) return; outputs++; output_index = i->index; snprintf(output_name, 64, "%s", i->name); K("pa_context_get_source_output_info_list", "one", "%s %u ch, mute %d", i->name, i->channel_map.channels, i->mute); }
static void so1_cb(pa_context *x, const pa_source_output_info *i, int eol, void *u) { if (eol) return; K("pa_context_get_source_output_info", "one", "%s vol %u mute %d", i->name, i->volume.values[0], i->mute); }
static void al_cb(pa_context *x, const pa_autoload_info *i, int eol, void *u) { K("pa_context_get_autoload_info_list", "cb", "eol %d %s", eol, pa_strerror(pa_context_errno(x))); }
static void st_cb(pa_stream *s, void *u) { stream_cb++; }
static void lat_cb(pa_stream *s, void *u) { latency_cb++; }
static void nothing(pa_stream *s, void *u) {}
static void moved(pa_stream *s, void *u) {}
static void attr_cb(pa_stream *s, void *u) {}
static void ev_cb(pa_stream *s, const char *n, pa_proplist *p, void *u) {}
static void cev_cb(pa_context *x, const char *n, pa_proplist *p, void *u) {}
static void on_read(pa_stream *s, size_t n, void *u) { read_cb++; }
static void tev(pa_mainloop_api *a, pa_time_event *e, const struct timeval *t, void *u) {}
static void sub_cb(pa_context *x, pa_subscription_event_type_t t, uint32_t idx, void *u) { event_count++; events[t & PA_SUBSCRIPTION_EVENT_FACILITY_MASK]++; }
static void cstate(pa_context *x, void *u) { state_cb++; }
static void m_cb(pa_stream *s, int ok, void *u) {}

int main(void) {
  setvbuf(stdout, 0, _IOLBF, 0);
  for (int p = -1; p <= PA_CHANNEL_POSITION_MAX; p++) {
    char n[16]; snprintf(n, 16, "%d", p);
    const char *s = pa_channel_position_to_string(p), *l = pa_channel_position_to_pretty_string(p);
    K("pa_channel_position_to_string", n, "%s / %s %d", s ? s : "null", l ? l : "null", s ? (int)pa_channel_position_from_string(s) : -1);
    if (p >= 0 && p < PA_CHANNEL_POSITION_MAX) {
      pa_channel_map m = { .channels = 2, .map = { PA_CHANNEL_POSITION_FRONT_LEFT, p } };
      char t[128]; K("pa_channel_map_snprint", n, "%s valid %d", pa_channel_map_snprint(t, sizeof t, &m), pa_channel_map_valid(&m));
    }
  }
  usleep(1500000);
  ml = pa_mainloop_new();
  pa_proplist *pl = pa_proplist_new(); pa_proplist_sets(pl, PA_PROP_APPLICATION_NAME, "more");
  c = pa_context_new_with_proplist(pa_mainloop_get_api(ml), "more", pl);
  K("pa_context_new_with_proplist", "n", "%s", c ? "context" : "null");
  K("pa_context_load_cookie_from_file", "missing", "%d", pa_context_load_cookie_from_file(c, "/nonexistent"));
  pa_context_set_state_callback(c, cstate, NULL);
  pa_context_set_event_callback(c, cev_cb, NULL);
  pa_context_ref(c); pa_context_unref(c);
  K("pa_context_get_tile_size", "before connect", "%s", pa_context_get_tile_size(c, NULL) == (size_t)-1 ? "none" : "some");
  pa_context_connect(c, NULL, 0, NULL);
  while (pa_context_get_state(c) != PA_CONTEXT_READY) if (pa_mainloop_iterate(ml, 1, NULL) < 0) return 1;
  K("pa_context_set_state_callback", "called", "%s", state_cb >= 3 ? "yes" : "no");
  K("pa_context_errno", "ready", "%d", pa_context_errno(c));
  K("pa_context_get_tile_size", "ready", "%s", pa_context_get_tile_size(c, NULL) > 0 ? "some" : "none");
  pa_context_set_subscribe_callback(c, sub_cb, NULL);
  for (int m = 1; m <= PA_SUBSCRIPTION_MASK_ALL; m <<= 1) { char n[16]; snprintf(n, 16, "%#x", m); OP("pa_context_subscribe", n, pa_context_subscribe(c, m, done_cb, NULL)); }
  OP("pa_context_subscribe", "null mask", pa_context_subscribe(c, PA_SUBSCRIPTION_MASK_NULL, done_cb, NULL));
  OP("pa_context_subscribe", "all", pa_context_subscribe(c, PA_SUBSCRIPTION_MASK_ALL, done_cb, NULL));
  pa_time_event *te = pa_context_rttime_new(c, pa_rtclock_now() + 5000000, tev, NULL);
  K("pa_context_rttime_new", "n", "%s", te ? "event" : "null");
  if (te) { pa_context_rttime_restart(c, te, PA_USEC_INVALID); ml && (pa_mainloop_get_api(ml)->time_free(te), 1); K("pa_context_rttime_restart", "disable", "ok"); }

  // a record stream the asynchronous way
  pa_sample_spec ss = { PA_SAMPLE_S16LE, 48000, 2 };
  pa_stream *r = pa_stream_new_with_proplist(c, "rec", &ss, NULL, pl);
  K("pa_stream_new_with_proplist", "n", "%s", r ? "stream" : "null");
  pa_stream_ref(r); pa_stream_unref(r);
  pa_stream_set_state_callback(r, st_cb, NULL); pa_stream_set_latency_update_callback(r, lat_cb, NULL);
  pa_stream_set_read_callback(r, on_read, NULL); pa_stream_set_write_callback(r, on_read, NULL);
  pa_stream_set_moved_callback(r, moved, NULL); pa_stream_set_suspended_callback(r, nothing, NULL);
  pa_stream_set_buffer_attr_callback(r, attr_cb, NULL); pa_stream_set_event_callback(r, ev_cb, NULL);
  pa_stream_set_overflow_callback(r, nothing, NULL); pa_stream_set_underflow_callback(r, nothing, NULL); pa_stream_set_started_callback(r, nothing, NULL);
  pa_buffer_attr a = { (uint32_t)-1, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1, 9600 };
  K("pa_stream_connect_record", "n", "%d", pa_stream_connect_record(r, NULL, &a, PA_STREAM_INTERPOLATE_TIMING | PA_STREAM_AUTO_TIMING_UPDATE | PA_STREAM_ADJUST_LATENCY));
  double t = now(); while (pa_stream_get_state(r) == PA_STREAM_CREATING && now() - t < 8) pa_mainloop_iterate(ml, 1, NULL);
  K("pa_stream_get_state", "record", "%d", pa_stream_get_state(r));
  spin(1.5);
  K("pa_stream_set_state_callback", "called", "%s", stream_cb ? "yes" : "no");
  K("pa_stream_set_read_callback", "called", "%s", read_cb ? "yes" : "no");
  K("pa_stream_set_latency_update_callback", "called", "%s", latency_cb ? "yes" : "no");
  size_t n = pa_stream_readable_size(r);
  K("pa_stream_readable_size", "after 1.5 s", "%s", n != (size_t)-1 && n > 4000 ? "data" : "none");
  const void *d = NULL; size_t len = 0; int got = pa_stream_peek(r, &d, &len);
  K("pa_stream_peek", "one", "%d %s %s", got, d ? "data" : "null", len ? "length" : "zero");
  if (len) K("pa_stream_drop", "one", "%d", pa_stream_drop(r));
  K("pa_stream_drop", "nothing peeked", "%s", pa_stream_drop(r) < 0 ? "refused" : "accepted");
  long total = 0; t = now();
  while (now() - t < 1) { spin(0.02); while (pa_stream_readable_size(r) > 0 && pa_stream_peek(r, &d, &len) == 0 && len) { total += len; pa_stream_drop(r); } }
  K("pa_stream_peek", "rate", "%s", total > 120000 && total < 260000 ? "a second a second" : "wrong");
  if (total <= 120000 || total >= 260000) printf("# total %ld\n", total);
  outputs = 0; wait_op(pa_context_get_source_output_info_list(c, so_cb, NULL));
  K("pa_context_get_source_output_info_list", "count", "%d", outputs);
  wait_op(pa_context_get_source_output_info(c, output_index, so1_cb, NULL));
  pa_cvolume v; pa_cvolume_set(&v, 2, PA_VOLUME_NORM / 2);
  OP("pa_context_set_source_output_volume", "half", pa_context_set_source_output_volume(c, output_index, &v, done_cb, NULL));
  OP("pa_context_set_source_output_mute", "on", pa_context_set_source_output_mute(c, output_index, 1, done_cb, NULL));
  wait_op(pa_context_get_source_output_info(c, output_index, so1_cb, NULL));
  OP("pa_context_move_source_output_by_index", "same source", pa_context_move_source_output_by_index(c, output_index, pa_stream_get_device_index(r), done_cb, NULL));
  OP("pa_context_move_source_output_by_name", "same source", pa_context_move_source_output_by_name(c, output_index, pa_stream_get_device_name(r), done_cb, NULL));
  OP("pa_context_move_source_output_by_name", "nothing", pa_context_move_source_output_by_name(c, output_index, "nothing", done_cb, NULL));
  OP("pa_context_set_source_output_mute", "no such", pa_context_set_source_output_mute(c, 4999, 1, done_cb, NULL));
  K("pa_stream_set_monitor_stream", "on record", "%s", pa_stream_set_monitor_stream(r, 0) < 0 ? pa_strerror(pa_context_errno(c)) : "ok");
  K("pa_stream_get_monitor_stream", "none", "%s", pa_stream_get_monitor_stream(r) == PA_INVALID_INDEX ? "invalid" : "set");
  K("pa_stream_disconnect", "record", "%d", pa_stream_disconnect(r));
  spin(0.3);
  K("pa_stream_get_state", "disconnected", "%d", pa_stream_get_state(r));
  pa_stream_unref(r);
  K("pa_context_subscribe", "events seen", "%s %s %s", events[PA_SUBSCRIPTION_EVENT_SOURCE_OUTPUT] ? "source-output" : "-", events[PA_SUBSCRIPTION_EVENT_CLIENT] ? "client" : "-", event_count ? "some" : "none");

  // peak detection: one value a fragment at 25 a second, as a level meter asks for it
  pa_sample_spec ps = { PA_SAMPLE_FLOAT32LE, 25, 1 };
  pa_stream *k = pa_stream_new(c, "peak", &ps, NULL);
  pa_buffer_attr ka = { (uint32_t)-1, (uint32_t)-1, (uint32_t)-1, (uint32_t)-1, sizeof(float) };
  K("pa_stream_connect_record", "peak detect", "%d", pa_stream_connect_record(k, NULL, &ka, PA_STREAM_PEAK_DETECT | PA_STREAM_ADJUST_LATENCY));
  spin(1.2);
  while (pa_stream_readable_size(k) > 0 && pa_stream_peek(k, &d, &len) == 0 && len) pa_stream_drop(k);
  int values = 0, inrange = 1; t = now();
  while (now() - t < 1) { spin(0.02); while (pa_stream_readable_size(k) > 0 && pa_stream_peek(k, &d, &len) == 0 && len) { for (size_t i = 0; d && i < len / 4; i++) { float f = ((const float *)d)[i]; if (f < 0 || f > 1.01) inrange = 0; values++; } pa_stream_drop(k); } }
  K("pa_stream_connect_record", "peak rate", "%s %s", values >= 15 && values <= 40 ? "25 a second" : "other", inrange ? "in range" : "out of range");
  if (values < 15 || values > 40) printf("# peak values %d\n", values);
  pa_stream_disconnect(k); pa_stream_unref(k);

  // monitors and uploads
  pa_stream *m = pa_stream_new(c, "mon", &ss, NULL);
  pa_stream_connect_record(m, "@DEFAULT_MONITOR@", NULL, 0); t = now(); while (pa_stream_get_state(m) == PA_STREAM_CREATING && now() - t < 3) pa_mainloop_iterate(ml, 1, NULL);
  K("pa_stream_connect_record", "default monitor", "%s", pa_stream_get_state(m) == PA_STREAM_READY ? "ready" : pa_strerror(pa_context_errno(c)));
  pa_stream_disconnect(m); pa_stream_unref(m);
  pa_stream *u = pa_stream_new(c, "up", &ss, NULL);
  K("pa_stream_connect_upload", "n", "%d", pa_stream_connect_upload(u, 4096)); spin(0.5);
  K("pa_stream_connect_upload", "state", "%d %s", pa_stream_get_state(u), pa_strerror(pa_context_errno(c)));
  K("pa_stream_finish_upload", "n", "%s", pa_stream_finish_upload(u) < 0 ? "refused" : "accepted"); pa_stream_unref(u);
  K("pa_stream_write_ext_free", "not ready", "%s", "skipped");
  OP("pa_context_add_autoload", "n", pa_context_add_autoload(c, "x", PA_AUTOLOAD_SINK, "module-null-sink", "", NULL, NULL));
  wait_op(pa_context_get_autoload_info_list(c, al_cb, NULL));
  pa_operation *o;
  o = pa_context_get_autoload_info_by_name(c, "x", PA_AUTOLOAD_SINK, NULL, NULL); K("pa_context_get_autoload_info_by_name", "n", "%s", o ? "operation" : pa_strerror(pa_context_errno(c))); if (o) wait_op(o);
  o = pa_context_get_autoload_info_by_index(c, 0, NULL, NULL); K("pa_context_get_autoload_info_by_index", "n", "%s", o ? "operation" : pa_strerror(pa_context_errno(c))); if (o) wait_op(o);
  OP("pa_context_remove_autoload_by_name", "n", pa_context_remove_autoload_by_name(c, "x", PA_AUTOLOAD_SINK, done_cb, NULL));
  OP("pa_context_remove_autoload_by_index", "n", pa_context_remove_autoload_by_index(c, 0, done_cb, NULL));
  o = pa_context_send_message_to_object(c, "/nothing", "x", NULL, NULL, NULL); K("pa_context_send_message_to_object", "nothing", "%s", o ? "operation" : "none"); if (o) wait_op(o);
  K("pa_context_errno", "after", "%s", pa_strerror(pa_context_errno(c)));
  pa_context_disconnect(c); pa_context_unref(c);

  // the simple API
  int err = 0; pa_sample_spec s1 = { PA_SAMPLE_S16LE, 44100, 2 };
  pa_simple *p = pa_simple_new(NULL, "s", PA_STREAM_PLAYBACK, NULL, "p", &s1, NULL, NULL, &err);
  K("pa_simple_new", "playback", "%s", p ? "ok" : pa_strerror(err));
  static short z[44100];
  K("pa_simple_write", "0.25 s", "%d", pa_simple_write(p, z, 44100, &err));
  pa_usec_t l = pa_simple_get_latency(p, &err);
  K("pa_simple_get_latency", "playing", "%s", l != (pa_usec_t)-1 && l < 1500000 ? "within" : "odd");
  t = now(); K("pa_simple_drain", "n", "%d", pa_simple_drain(p, &err)); K("pa_simple_drain", "took", "%s", now() - t < 1.0 ? "short" : "long");
  K("pa_simple_drain", "twice", "%d", pa_simple_drain(p, &err));
  pa_simple_write(p, z, 44100, &err); t = now(); K("pa_simple_flush", "n", "%d", pa_simple_flush(p, &err)); K("pa_simple_drain", "after flush", "%d %s", pa_simple_drain(p, &err), now() - t < 0.5 ? "short" : "long");
  pa_simple_free(p); K("pa_simple_free", "n", "ok");
  pa_simple *q = pa_simple_new(NULL, "s", PA_STREAM_RECORD, NULL, "r", &s1, NULL, NULL, &err);
  K("pa_simple_new", "record", "%s", q ? "ok" : pa_strerror(err));
  t = now(); K("pa_simple_read", "0.5 s", "%d", pa_simple_read(q, z, 88200, &err)); K("pa_simple_read", "took", "%s", now() - t > 0.3 && now() - t < 1.5 ? "about half" : "odd");
  if (!(now() - t > 0.3 && now() - t < 1.5)) printf("# read took %.2f\n", now() - t);
  K("pa_simple_write", "on record", "%d", pa_simple_write(q, z, 100, &err));
  K("pa_simple_read", "after", "%s", pa_strerror(err));
  pa_simple_free(q);
  p = pa_simple_new(NULL, "s", PA_STREAM_PLAYBACK, "no-such-sink", "p", &s1, NULL, NULL, &err); K("pa_simple_new", "no such sink", "%s", p ? "ok" : pa_strerror(err));
  pa_sample_spec bad = { PA_SAMPLE_S16LE, 0, 2 }; p = pa_simple_new(NULL, "s", PA_STREAM_PLAYBACK, NULL, "p", &bad, NULL, NULL, &err); K("pa_simple_new", "rate 0", "%s", p ? "ok" : pa_strerror(err));
  printf("# done\n");
  return 0;
}
