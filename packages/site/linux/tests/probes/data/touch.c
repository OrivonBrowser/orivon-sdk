/* A drag begun and ended by a finger, from a window onto itself: wl_data_device.start_drag with the serial of a touch.
   t prints what came. The person's finger goes down, moves and lifts; no pointer takes part. */
#include "common.h"
static int downs, ups, cancels; static Source *src; static Conn *me; static uint32_t entered; static Offer *drag;
static const char body[] = "carried by a finger";
static Payload text[1] = { { "text/plain;charset=utf-8", (const uint8_t *) body, sizeof body - 1 } };
static void on_button (Conn *c, uint32_t b, int down) {}
static void on_key (Conn *c, uint32_t code) {}
static void dd_enter (void *d, struct wl_data_device *dd, uint32_t s, struct wl_surface *su, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {
  drag = of (o); entered = s; say ("obs drag enter %d types", drag ? drag->ntypes : 0);
  if (drag) { wl_data_offer_accept (drag->proxy, s, text[0].type); wl_data_offer_set_actions (drag->proxy, 1, 1); }
}
static void dd_leave (void *d, struct wl_data_device *dd) { say ("obs drag leave"); }
static int moves; static void dd_motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) { if (!moves++) say ("obs drag moves"); }
static void dd_drop (void *d, struct wl_data_device *dd) {
  uint8_t *got; size_t n; int ended = take (d, drag, text[0].type, &got, &n, 5000);
  wl_data_offer_finish (drag->proxy); wl_display_flush (me->display);
  say ("obs drop ended=%d [%.*s]", ended, (int) n, got ? (char *) got : "");
}
static void t_down (void *d, struct wl_touch *t, uint32_t serial, uint32_t time, struct wl_surface *s, int32_t id, wl_fixed_t x, wl_fixed_t y) {
  say ("obs touch down %d", ++downs);
  src = source (me, "f", text, 1); wl_data_source_set_actions (src->proxy, 1);
  wl_data_device_start_drag (me->device, src->proxy, me->surface, NULL, serial); wl_display_flush (me->display);
}
static void t_up (void *d, struct wl_touch *t, uint32_t serial, uint32_t time, int32_t id) { say ("obs touch up %d", ++ups); }
static void t_motion (void *d, struct wl_touch *t, uint32_t time, int32_t id, wl_fixed_t x, wl_fixed_t y) {}
static void t_frame (void *d, struct wl_touch *t) {}
static void t_cancel (void *d, struct wl_touch *t) { say ("obs touch cancel %d", ++cancels); }
static const struct wl_touch_listener touches = { t_down, t_up, t_motion, t_frame, t_cancel };
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0); signal (SIGPIPE, SIG_IGN);
  me = connect_as ("A", 0); window (me, 1); wait_focus (me);
  wl_touch_add_listener (wl_seat_get_touch (me->seat), &touches, NULL); wl_display_roundtrip (me->display);
  say ("touch ready");
  for (;;) if (pump (1000, NULL, NULL, -1, NULL, NULL) == 0 && wl_display_get_error (me->display)) return 1;
}
