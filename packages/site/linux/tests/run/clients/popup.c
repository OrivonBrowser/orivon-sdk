/* A press opens a popup with a grab at that place; a press outside it ends it. */
#include "window.h"

static int px, py; static uint32_t press;
static struct wl_surface *menu; static struct xdg_surface *xmenu; static struct xdg_popup *popup;

static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x3b4252); rect (p, w, h, 40, 40, 160, 40, 0x88c0d0); }
static void draw_menu (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x000000); rect (p, w, h, 1, 1, w - 2, h - 2, 0xeceff4); for (int i = 0; i < 4; i++) rect (p, w, h, 10, 12 + i * 24, w - 20, 12, 0x4c566a); }

static void close_menu (void) {
  if (!popup) return;
  xdg_popup_destroy (popup); xdg_surface_destroy (xmenu); wl_surface_destroy (menu);
  popup = NULL;
}
static void menu_configure (void *d, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure (s, serial); show (menu, 140, 110, draw_menu); printf ("popup shown\n"); }
static const struct xdg_surface_listener menu_listener = { menu_configure };
static void placed (void *d, struct xdg_popup *p, int32_t x, int32_t y, int32_t w, int32_t h) { printf ("popup at %d %d %dx%d\n", x, y, w, h); }
static void dismissed (void *d, struct xdg_popup *p) { printf ("popup done\n"); close_menu (); }
static const struct xdg_popup_listener popup_listener = { placed, dismissed };

static void open_menu (void) {
  struct xdg_positioner *at = xdg_wm_base_create_positioner (wm);
  xdg_positioner_set_size (at, 140, 110); xdg_positioner_set_anchor_rect (at, px, py, 1, 1);
  xdg_positioner_set_anchor (at, XDG_POSITIONER_ANCHOR_BOTTOM_RIGHT); xdg_positioner_set_gravity (at, XDG_POSITIONER_GRAVITY_BOTTOM_RIGHT);
  xdg_positioner_set_constraint_adjustment (at, XDG_POSITIONER_CONSTRAINT_ADJUSTMENT_SLIDE_X | XDG_POSITIONER_CONSTRAINT_ADJUSTMENT_SLIDE_Y);
  menu = wl_compositor_create_surface (compositor); xmenu = xdg_wm_base_get_xdg_surface (wm, menu);
  xdg_surface_add_listener (xmenu, &menu_listener, NULL);
  popup = xdg_surface_get_popup (xmenu, xsurface, at);
  xdg_popup_add_listener (popup, &popup_listener, NULL);
  xdg_popup_grab (popup, seat, press);
  xdg_positioner_destroy (at); wl_surface_commit (menu);
}

static struct wl_surface *under;
static void enter (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) { under = s; px = wl_fixed_to_int (x); py = wl_fixed_to_int (y); }
static void leave (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) {}
static void motion (void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y) { px = wl_fixed_to_int (x); py = wl_fixed_to_int (y); }
static void button (void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t which, uint32_t state) {
  if (!state) return;
  press = serial;
  if (popup) { if (under != menu) { close_menu (); printf ("popup closed\n"); } } else open_menu ();
}
static void axis (void *d, struct wl_pointer *p, uint32_t time, uint32_t a, wl_fixed_t v) {}
static void frame (void *d, struct wl_pointer *p) {}
static void source (void *d, struct wl_pointer *p, uint32_t s) {}
static void stop (void *d, struct wl_pointer *p, uint32_t time, uint32_t a) {}
static void discrete (void *d, struct wl_pointer *p, uint32_t a, int32_t steps) {}
static const struct wl_pointer_listener pointer_listener = { enter, leave, motion, button, axis, frame, source, stop, discrete };

int main (void) {
  open_window ("popup");
  wl_display_roundtrip (display);
  if (!seat) { fprintf (stderr, "no seat\n"); return 1; }
  wl_pointer_add_listener (wl_seat_get_pointer (seat), &pointer_listener, NULL);
  while (running && wl_display_dispatch (display) >= 0) {}
  return 0;
}
