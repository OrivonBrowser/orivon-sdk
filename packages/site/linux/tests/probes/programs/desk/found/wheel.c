/* Prints what the seat says of a wheel: the axis value, its value120 (or discrete), per frame. */
#include "../../../../run/clients/window.h"
static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x2e3440); }
static void enter (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) {}
static void leave (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) {}
static void motion (void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y) {}
static void button (void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t which, uint32_t state) {}
static void axis (void *d, struct wl_pointer *p, uint32_t time, uint32_t which, wl_fixed_t value) { printf ("axis %u %.1f\n", which, wl_fixed_to_double (value)); }
static void frame (void *d, struct wl_pointer *p) { printf ("frame\n"); }
static void source (void *d, struct wl_pointer *p, uint32_t s) { printf ("source %u\n", s); }
static void stop (void *d, struct wl_pointer *p, uint32_t time, uint32_t a) {}
static void discrete (void *d, struct wl_pointer *p, uint32_t a, int32_t steps) { printf ("discrete %u %d\n", a, steps); }
static void value120 (void *d, struct wl_pointer *p, uint32_t a, int32_t v) { printf ("value120 %u %d\n", a, v); }
static void relative (void *d, struct wl_pointer *p, uint32_t a, uint32_t dir) {}
static const struct wl_pointer_listener pointer_listener = { enter, leave, motion, button, axis, frame, source, stop, discrete, value120, relative };
static struct wl_seat *seat8;
static void add (void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t v) { if (!strcmp (i, "wl_seat")) seat8 = wl_registry_bind (r, name, &wl_seat_interface, v < 9 ? v : 9); }
static void gone (void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener listener = { add, gone };
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  open_window ("wheel");
  wl_registry_add_listener (wl_display_get_registry (display), &listener, NULL);
  wl_display_roundtrip (display);
  if (!seat8) return 1;
  wl_pointer_add_listener (wl_seat_get_pointer (seat8), &pointer_listener, NULL);
  printf ("ready %u\n", wl_seat_get_version (seat8));
  while (running && wl_display_dispatch (display) >= 0) {}
  return 0;
}
