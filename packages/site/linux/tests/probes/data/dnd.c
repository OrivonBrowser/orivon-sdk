/* Drag and drop: the pointer drags from the window onto itself (or onto a second connection's window that appears on the
   way), each scenario chosen by a key. Every event of the source and of the target is printed, "obs <scenario> ...": the
   same lines on Linux and in a tab is the pass. */
#include "common.h"

#define obs(...) do { printf ("obs %c ", scen); printf (__VA_ARGS__); putchar ('\n'); fflush (stdout); } while (0)

static char scen = '-';
static Conn *a, *b;
static Source *src; static int moved, dragging, dropped, have_icon, armed;
static Offer *offer;
static struct wl_surface *icon;

typedef struct { uint32_t source, target, preferred; int accept, finish, destroy_offer, no_source, die, second; } Plan;
static Plan plan;

static Payload payloads[] = { { "text/plain;charset=utf-8", (const uint8_t *) "dragged text", 12 }, { "text/uri-list", (const uint8_t *) "file:///tmp/a\r\n", 15 } };

static void started (void) {
  if (dragging) return;
  dragging = 1; moved = 0; dropped = 0; offer = NULL;
  src = plan.no_source ? NULL : source (a, "src", payloads, 2);
  if (src) wl_data_source_set_actions (src->proxy, plan.source);
  if (!have_icon) { icon = wl_compositor_create_surface (a->compositor); have_icon = 1; }
  wl_data_device_start_drag (a->device, src ? src->proxy : NULL, a->surface, icon, a->button_serial);
  paint (a, icon, 32, 32, 0xffffff);
}
static void on_button (Conn *c, uint32_t button, int down) {
  obs ("button %u %d at %s", button, down, c->name);
  if (down && c == a && button == 0x110 && armed) { armed = 0; started (); }
  if (!down) { dragging = 0; }
}
static void on_key (Conn *c, uint32_t code) {
  static const Plan plans[] = {
    { 3, 3, 1, 1, 1 },          /* 1 copy preferred */
    { 3, 3, 2, 1, 1 },          /* 2 move preferred */
    { 7, 7, 4, 1, 1 },          /* 3 ask */
    { 3, 3, 1, 0, 0 },          /* 4 the target accepts nothing */
    { 3, 3, 1, 1, 0, 1 },       /* 5 the target drops its offer without finishing */
    { 1, 2, 2, 1, 1 },          /* 6 no action in common */
    { 3, 3, 1, 1, 0, 0, 1 },    /* 7 a drag with no source */
    { 3, 3, 1, 1, 1, 0, 0, 1 }, /* 8 the source is destroyed in the middle */
    { 3, 3, 1, 1, 1, 0, 0, 0, 1 }, /* 9 a second program's window appears under the pointer */
    { 3, 3, 1, 1, 0 },          /* 0 the target never finishes and keeps its offer */
  };
  if (code >= 2 && code <= 11) { scen = "1234567890"[code - 2]; plan = plans[code - 2]; dragging = 0; armed = 1; obs ("ready"); }
  if (code == 1) obs ("escape reached the program");
}

static void dd_enter (void *d, struct wl_data_device *dd, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {
  Conn *c = d; Offer *x_ = of (o);
  obs ("%s enter offer=%s types=%d actions=%u", c->name, o ? "yes" : "no", x_ ? x_->ntypes : 0, x_ ? x_->actions : 0);
  offer = x_; moved = 0;
  if (!x_) return;
  x_->actions = x_->actions;
  wl_data_offer_accept (x_->proxy, serial, plan.accept ? "text/plain;charset=utf-8" : NULL);
  wl_data_offer_set_actions (x_->proxy, plan.target, plan.preferred);
}
static void dd_leave (void *d, struct wl_data_device *dd) { Conn *c = d; obs ("%s leave", c->name);  }
static void dd_motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) {
  Conn *c = d; if (moved++ == 0) obs ("%s motion", c->name);
  if (plan.die && src && moved == 2) { obs ("source destroyed"); wl_data_source_destroy (src->proxy); src->proxy = NULL; src = NULL; }
}
static void dd_drop (void *d, struct wl_data_device *dd) {
  /* Reading pumps the events, a leave among them: the offer is held here. */
  Conn *c = d; Offer *o = offer; dropped = 1; obs ("%s drop action=%u", c->name, o ? o->action : 0);
  if (!o) return;
  uint8_t *got; size_t len;
  if (o->action == 4) { wl_data_offer_set_actions (o->proxy, 1, 1); settle (200); obs ("%s after ask: action=%u", c->name, o->action); }
  int ended = take (c, o, "text/plain;charset=utf-8", &got, &len, 3000);
  obs ("%s received ended=%d '%.*s'", c->name, ended, (int) len, got ? (char *) got : "");
  if (plan.finish) wl_data_offer_finish (o->proxy);
  if (plan.destroy_offer || plan.finish) wl_data_offer_destroy (o->proxy);
  offer = NULL; wl_display_flush (c->display);
}

static void second_window (void) {
  b = connect_as ("B", 0); window (b, 1); wl_display_roundtrip (b->display); wl_display_roundtrip (b->display);
}
static void half_input (Conn *c) {
  struct wl_region *r = wl_compositor_create_region (c->compositor); wl_region_add (r, 0, 0, 500, 2000);
  wl_surface_set_input_region (c->surface, r); wl_region_destroy (r); wl_surface_commit (c->surface);
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); signal (SIGPIPE, SIG_IGN); verbose = 1;
  a = connect_as ("A", 0); window (a, 1); wait_focus (a); half_input (a);
  say ("dnd ready");
  int seen = 0; uint64_t began = now_ms ();
  while (now_ms () - began < 250000) {
    pump (20, NULL, NULL, -1, NULL, NULL);
    if (plan.second && dragging && !b && moved > 1) second_window ();
    if (src) {
      static int c0, d0, f0; static uint32_t a0; static const char *t0;
      if (src->cancelled != c0) { c0 = src->cancelled; if (c0) obs ("source cancelled"); }
      if (src->dropped != d0) { d0 = src->dropped; if (d0) obs ("source dnd_drop_performed"); }
      if (src->finished != f0) { f0 = src->finished; if (f0) obs ("source dnd_finished"); }
      if (src->action != a0) { a0 = src->action; obs ("source action %u", a0); }
      if (src->target != t0) { t0 = src->target; obs ("source target %s", t0 ? t0 : "(null)"); }
    }
  }
  return 0;
}
