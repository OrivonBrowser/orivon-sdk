/* The Wayland half of the bridge probe, started by xbridge.c: c copies text, h text with HTML, b 3 MB, v prints what the
   selection holds, d drops the source. */
#include "../common.h"

static void on_button (Conn *c, uint32_t b, int down) {}
static void dd_enter (void *d, struct wl_data_device *dd, uint32_t s, struct wl_surface *su, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {}
static void dd_leave (void *d, struct wl_data_device *dd) {}
static void dd_motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void dd_drop (void *d, struct wl_data_device *dd) {}
static uint32_t sum (const uint8_t *p, size_t n) { uint32_t h = 2166136261u; for (size_t i = 0; i < n; i++) h = (h ^ p[i]) * 16777619; return h; }
static Payload text[1], both[2], big[1];
static Source *held;

static void copy (Conn *c, Payload *p, int n, const char *what) {
  held = source (c, "w", p, n); wl_data_device_set_selection (c->device, held->proxy, c->serial); wl_display_flush (c->display); say ("wl copied %s", what);
}
static void on_key (Conn *c, uint32_t code) {
  if (code == 46) copy (c, text, 1, "text");
  if (code == 35) copy (c, both, 2, "html");
  if (code == 48) copy (c, big, 1, "big");
  if (code == 32 && held) { wl_data_source_destroy (held->proxy); held = NULL; wl_display_flush (c->display); say ("wl dropped"); }
  if (code == 47) {
    Offer *o = c->selection;
    if (!o) { say ("wl paste nothing"); return; }
    char line[1024] = ""; const char *type = NULL;
    for (int i = 0; i < o->ntypes; i++) { strcat (line, o->types[i]); strcat (line, " "); if (!strcmp (o->types[i], "text/plain;charset=utf-8")) type = o->types[i]; }
    say ("wl types %s", line);
    if (!type) return;
    uint8_t *got; size_t len; int ended = take (c, o, type, &got, &len, 8000);
    if (len < 80) say ("wl paste ended=%d [%.*s]", ended, (int) len, got ? (char *) got : "");
    else say ("wl paste ended=%d size=%zu sum=%08x", ended, len, sum (got, len));
  }
}

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0); signal (SIGPIPE, SIG_IGN); verbose = 0;
  static const char one[] = "from-wayland h\xc3\xa9 \xf0\x9f\x98\x80";
  size_t n = 3 << 20; uint8_t *b = malloc (n); memset (b, 'w', n);
  text[0] = (Payload) { "text/plain;charset=utf-8", (const uint8_t *) one, sizeof one - 1 };
  both[0] = (Payload) { "text/plain;charset=utf-8", (const uint8_t *) "bold", 4 };
  both[1] = (Payload) { "text/html", (const uint8_t *) "<b>bold</b>", 11 };
  big[0] = (Payload) { "text/plain;charset=utf-8", b, n };
  Conn *a = connect_as ("A", 0);
  /* A window of one size only floats over the X window that fills the canvas, instead of filling it too. */
  a->keyboard = wl_seat_get_keyboard (a->seat); wl_keyboard_add_listener (a->keyboard, &keyboard_listener, a);
  a->pointer = wl_seat_get_pointer (a->seat); wl_pointer_add_listener (a->pointer, &pointer_listener, a);
  a->surface = wl_compositor_create_surface (a->compositor);
  a->xsurface = xdg_wm_base_get_xdg_surface (a->wm, a->surface); xdg_surface_add_listener (a->xsurface, &xsurface_listener, a);
  a->toplevel = xdg_surface_get_toplevel (a->xsurface); xdg_toplevel_add_listener (a->toplevel, &top_listener, a);
  xdg_toplevel_set_title (a->toplevel, "wl"); a->width = 300; a->height = 200;
  xdg_toplevel_set_min_size (a->toplevel, 300, 200); xdg_toplevel_set_max_size (a->toplevel, 300, 200);
  wl_surface_commit (a->surface);
  wait_focus (a);
  say ("wl ready");
  for (;;) if (pump (1000, NULL, NULL, -1, NULL, NULL) == 0 && wl_display_get_error (a->display)) return 1;
}
