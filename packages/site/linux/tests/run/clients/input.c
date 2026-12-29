/* Says what the seat told it, and marks each press where it happened. */
#include "window.h"

static int px, py, marks[64][2], count;
static void draw (uint32_t *p, int w, int h) {
  rect (p, w, h, 0, 0, w, h, 0x2e3440);
  rect (p, w, h, 40, 40, w - 80, 60, 0xeceff4);
  for (int i = 0; i < count; i++) rect (p, w, h, marks[i][0] - 5, marks[i][1] - 5, 10, 10, 0xa3be8c);
}

static void enter (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) { px = wl_fixed_to_int (x); py = wl_fixed_to_int (y); }
static void leave (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) {}
static void motion (void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y) { px = wl_fixed_to_int (x); py = wl_fixed_to_int (y); }
static void button (void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t which, uint32_t state) {
  printf ("button %u %s %d %d\n", which, state ? "down" : "up", px, py);
  if (state && count < 64) { marks[count][0] = px; marks[count][1] = py; count++; redraw (); }
}
static void axis (void *d, struct wl_pointer *p, uint32_t time, uint32_t which, wl_fixed_t value) { printf ("axis %u %s\n", which, value > 0 ? "+" : "-"); }
static void frame (void *d, struct wl_pointer *p) {}
static void source (void *d, struct wl_pointer *p, uint32_t s) {}
static void stop (void *d, struct wl_pointer *p, uint32_t time, uint32_t a) {}
static void discrete (void *d, struct wl_pointer *p, uint32_t a, int32_t steps) {}
static const struct wl_pointer_listener pointer_listener = { enter, leave, motion, button, axis, frame, source, stop, discrete };

static void keymap (void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) { close (fd); printf ("keymap %u\n", format); }
static void kenter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) { printf ("focus\n"); }
static void kleave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) { printf ("unfocus\n"); }
static void key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state) { printf ("key %u %s\n", code, state ? "down" : "up"); }
static void modifiers (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t down, uint32_t latched, uint32_t locked, uint32_t group) {}
static void repeat (void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, kenter, kleave, key, modifiers, repeat };

int main (void) {
  open_window ("input");
  wl_display_roundtrip (display);
  if (!seat) { fprintf (stderr, "no seat\n"); return 1; }
  wl_pointer_add_listener (wl_seat_get_pointer (seat), &pointer_listener, NULL);
  wl_keyboard_add_listener (wl_seat_get_keyboard (seat), &keyboard_listener, NULL);
  while (running && wl_display_dispatch (display) >= 0) {}
  return 0;
}
