/* Who is under the pointer: input regions with a hole, an empty one, a child outside its parent, and a child put below.
   Each press prints the name of the surface it reached and the place in it. */
#include "wl.h"

static Conn *c;
static const char *names[8]; static struct wl_surface *surfaces[8]; static int count;
static const char *on = "nothing"; static int px, py, presses;

static void p_enter (void *d, struct wl_pointer *p, uint32_t s, struct wl_surface *f, wl_fixed_t x, wl_fixed_t y) {
  on = "unknown"; for (int i = 0; i < count; i++) if (surfaces[i] == f) on = names[i];
  px = wl_fixed_to_int (x); py = wl_fixed_to_int (y);
}
static void p_leave (void *d, struct wl_pointer *p, uint32_t s, struct wl_surface *f) { on = "nothing"; }
static void p_motion (void *d, struct wl_pointer *p, uint32_t t, wl_fixed_t x, wl_fixed_t y) { px = wl_fixed_to_int (x); py = wl_fixed_to_int (y); }
static void p_button (void *d, struct wl_pointer *p, uint32_t s, uint32_t t, uint32_t b, uint32_t state) {
  if (state) {
    printf ("press %d %s %d %d\n", ++presses, on, px, py);
    /* The stamp is on the program's monotonic clock, as a desktop compositor's is. */
    int32_t age = (int32_t) ((uint32_t) now_ms () - t);
    check ("wl_pointer.button.time.monotonic", age > -1000 && age < 30000, "%d ms from CLOCK_MONOTONIC", age);
  }
}
static void p_axis (void *d, struct wl_pointer *p, uint32_t t, uint32_t a, wl_fixed_t v) {}
static const struct wl_pointer_listener p_l = { p_enter, p_leave, p_motion, p_button, p_axis };

static struct wl_surface *add (const char *name, struct wl_surface *s) { names[count] = name; surfaces[count++] = s; return s; }
static struct wl_surface *child (const char *name, struct wl_surface *parent, int x, int y, int w, int h, uint32_t colour) {
  struct wl_surface *s = add (name, wl_compositor_create_surface (c->comp));
  struct wl_subsurface *u = wl_subcompositor_get_subsurface (c->sub, s, parent);
  wl_subsurface_set_position (u, x, y); wl_subsurface_set_desync (u);
  put (s, buffer_of (c, w, h, 1, colour));
  return s;
}

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  c = connect_display ();
  unsigned name = 0, ver = 0; const char *at = strstr (c->globals, " wl_seat:"); sscanf (at, " wl_seat:%u:%u", &ver, &name);
  struct wl_seat *seat = wl_registry_bind (c->reg, name, &wl_seat_interface, ver < 4 ? ver : 4);
  wl_display_roundtrip (c->d);
  wl_pointer_add_listener (wl_seat_get_pointer (seat), &p_l, NULL);
  Win *w = window_of (c, 1);
  add ("window", w->s);
  struct wl_surface *holed = child ("holed", w->s, 100, 100, 200, 200, 0xffc04040);
  struct wl_region *r = wl_compositor_create_region (c->comp);
  wl_region_add (r, 0, 0, 200, 200); wl_region_subtract (r, 50, 50, 100, 100);
  wl_surface_set_input_region (holed, r); wl_region_destroy (r); wl_surface_commit (holed);
  struct wl_surface *deaf = child ("deaf", w->s, 350, 100, 100, 100, 0xff40c040);
  r = wl_compositor_create_region (c->comp); wl_surface_set_input_region (deaf, r); wl_region_destroy (r); wl_surface_commit (deaf);
  struct wl_surface *parent = child ("parent", w->s, 500, 100, 80, 80, 0xff4040c0);
  child ("outside", parent, 100, 20, 60, 60, 0xffc0c040);
  wl_surface_commit (parent);
  Frame *f = frame_on (w->s); put (w->s, buffer_of (c, 800, 600, 1, 0xff404040)); wait_for (c->d, &f->done, 3000);
  printf ("ready\n");
  for (int i = 0; i < 900 && presses < 5; i++) wait_for (c->d, NULL, 100);
  printf ("done input\n");
  return 0;
}
