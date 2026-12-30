// A program a person works with: windows, menus and title bars, told to a log line by line. A key pressed in a window
// does one thing to it, so that a script of keys and clicks drives every case. Arguments:
//   --ssd            the display draws the title bars
//   --stubborn       a window asked to close stays
//   --windows N      N windows after the first, with --titles for long, empty and non-Latin ones
// Keys: m/u maximize or not, f/g fullscreen or not, n minimize, w new window, d a dialog of this one, c destroy this one,
// o geometry larger than the surface, s smaller minimum and maximum size, e exit, x abort, r unparent, b say state.
// A press: left on the top 40 pixels moves the window itself (xdg_toplevel.move), on the right or bottom 20 pixels
// resizes it (xdg_toplevel.resize), a right press opens a menu with a grab, a middle press a menu without one.
#include "common.h"
#include <linux/input-event-codes.h>
#include <xkbcommon/xkbcommon-keysyms.h>

#define MAX 64
typedef struct { Win *w; char name[8]; struct zxdg_toplevel_decoration_v1 *z; int width, height; uint32_t colour; } Top;
static Conn *c; static Top tops[MAX]; static int ntops, ssd, stubborn, titles, running = 1;
static struct wl_surface *pointer_on, *keys_on; static double px, py; static uint32_t press;
static Win *menus[8]; static int nmenus, popups_made;

static const char *states_of (uint32_t s) {
  static char t[96]; t[0] = 0;
  if (s & 1u << 1) strcat (t, " maximized"); if (s & 1u << 2) strcat (t, " fullscreen"); if (s & 1u << 3) strcat (t, " resizing");
  if (s & 1u << 4) strcat (t, " activated"); if (s & 1u << 9) strcat (t, " suspended");
  return t;
}
static Top *top_of (struct wl_surface *s) { for (int i = 0; i < ntops; i++) if (tops[i].w && tops[i].w->s == s) return &tops[i]; return NULL; }
static const char *name_of (struct wl_surface *s) {
  Top *t = top_of (s); if (t) return t->name;
  for (int i = 0; i < nmenus; i++) if (menus[i]->s == s) { static char n[8]; snprintf (n, sizeof n, "menu%d", i + 1); return n; }
  return "?";
}
static void paint (Top *t) { attach (t->w, t->width, t->height, t->colour); }
static void top_config (void *d, struct xdg_surface *s, uint32_t serial) {
  Top *t = d; xdg_surface_ack_configure (s, serial);
  int w = t->w->w > 0 ? t->w->w : t->width, h = t->w->h > 0 ? t->w->h : t->height;
  printf ("%s configure %dx%d%s\n", t->name, t->w->w, t->w->h, states_of (t->w->states));
  t->width = w; t->height = h; paint (t);
}
static const struct xdg_surface_listener top_surface_l = { top_config };
static void closed (void *d, struct xdg_toplevel *x);
static const struct xdg_toplevel_listener stage_top_l = { on_top_configure, closed, on_bounds, on_caps };

static Top *new_top (const char *title, Top *parent, int width, int height) {
  if (ntops >= MAX) return NULL;
  Top *t = &tops[ntops]; snprintf (t->name, sizeof t->name, "%c%d", 'A' + ntops % 26, ntops / 26);
  if (ntops < 26) t->name[1] = 0;
  t->width = width; t->height = height; static const uint32_t colours[] = { 0x2e3440, 0x88c0d0, 0xbf616a, 0xa3be8c, 0xebcb8b, 0xb48ead };
  t->colour = colours[ntops % 6]; ntops++;
  t->w = calloc (1, sizeof (Win)); t->w->c = c; t->w->s = wl_compositor_create_surface (c->compositor);
  t->w->x = xdg_wm_base_get_xdg_surface (c->wm, t->w->s); xdg_surface_add_listener (t->w->x, &top_surface_l, t);
  t->w->t = xdg_surface_get_toplevel (t->w->x); xdg_toplevel_add_listener (t->w->t, &stage_top_l, t->w);
  xdg_toplevel_set_title (t->w->t, title);
  if (parent) xdg_toplevel_set_parent (t->w->t, parent->w->t);
  if (ssd && c->deco) { t->z = zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, t->w->t); zxdg_toplevel_decoration_v1_set_mode (t->z, 2); }
  wl_surface_commit (t->w->s);
  return t;
}
static void drop_top (Top *t) {
  if (!t->w) return;
  if (t->z) zxdg_toplevel_decoration_v1_destroy (t->z);
  destroy_window (t->w); t->w = NULL; printf ("%s destroyed\n", t->name);
  for (int i = 0; i < ntops; i++) if (tops[i].w) return;
  running = 0;
}
static void closed (void *d, struct xdg_toplevel *x) {
  Win *w = d;
  for (int i = 0; i < ntops; i++) if (tops[i].w == w) { printf ("%s close asked\n", tops[i].name); if (!stubborn) drop_top (&tops[i]); return; }
}

static void menu_config (void *d, struct xdg_surface *s, uint32_t serial) {
  Win *m = d; xdg_surface_ack_configure (s, serial); attach (m, m->pw, m->ph, 0xeceff4);
  for (int i = 0; i < nmenus; i++) if (menus[i] == m) printf ("menu%d at %d %d %dx%d\n", i + 1, m->px, m->py, m->pw, m->ph);
}
static const struct xdg_surface_listener menu_surface_l = { menu_config };
static void drop_menu (void) { if (nmenus) { nmenus--; destroy_popup (menus[nmenus]); } }
static void menu_done (void *d, struct xdg_popup *p) {
  for (int i = 0; i < nmenus; i++) if (menus[i] == d) { printf ("menu%d done\n", i + 1); while (nmenus > i) drop_menu (); return; }
}
static const struct xdg_popup_listener menu_l = { on_popup_configure, menu_done, on_repositioned };
static void open_menu (Win *over, int x, int y, int grab) {
  if (nmenus >= 8) return;
  struct xdg_positioner *p = positioner (c, 160, 120, x, y, 1, 1);
  xdg_positioner_set_anchor (p, XDG_POSITIONER_ANCHOR_BOTTOM_RIGHT); xdg_positioner_set_gravity (p, XDG_POSITIONER_GRAVITY_BOTTOM_RIGHT);
  xdg_positioner_set_constraint_adjustment (p, 63);
  Win *m = calloc (1, sizeof (Win)); m->c = c; m->s = wl_compositor_create_surface (c->compositor);
  m->x = xdg_wm_base_get_xdg_surface (c->wm, m->s); xdg_surface_add_listener (m->x, &menu_surface_l, m);
  m->p = xdg_surface_get_popup (m->x, over->x, p); xdg_popup_add_listener (m->p, &menu_l, m); xdg_positioner_destroy (p);
  if (grab) xdg_popup_grab (m->p, c->seat, press);
  menus[nmenus++] = m; popups_made++; wl_surface_commit (m->s);
}

static void enter (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) {
  pointer_on = s; px = wl_fixed_to_double (x); py = wl_fixed_to_double (y); if (s) printf ("%s pointer enter %.0f %.0f\n", name_of (s), px, py);
}
static void leave (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) { if (s) printf ("%s pointer leave\n", name_of (s)); pointer_on = NULL; }
static void motion (void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y) { px = wl_fixed_to_double (x); py = wl_fixed_to_double (y); }
static void button (void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t which, uint32_t state) {
  if (!pointer_on) return;
  printf ("%s button %u %s at %.0f %.0f\n", name_of (pointer_on), which, state ? "down" : "up", px, py);
  if (!state) return;
  press = serial;
  Top *t = top_of (pointer_on);
  if (!t) { for (int i = 0; i < nmenus; i++) if (menus[i]->s == pointer_on && which == BTN_RIGHT) open_menu (menus[i], (int) px, (int) py, 1); return; }
  if (which == BTN_RIGHT) open_menu (t->w, (int) px, (int) py, 1);
  else if (which == BTN_MIDDLE) open_menu (t->w, (int) px, (int) py, 0);
  else if (py < 40) xdg_toplevel_move (t->w->t, c->seat, serial);
  else {
    uint32_t edges = (px >= t->width - 20 ? XDG_TOPLEVEL_RESIZE_EDGE_RIGHT : px < 20 ? XDG_TOPLEVEL_RESIZE_EDGE_LEFT : 0) |
      (py >= t->height - 20 ? XDG_TOPLEVEL_RESIZE_EDGE_BOTTOM : py < 60 ? XDG_TOPLEVEL_RESIZE_EDGE_TOP : 0);
    if (edges) xdg_toplevel_resize (t->w->t, c->seat, serial, edges);
  }
}
static void axis (void *d, struct wl_pointer *p, uint32_t time, uint32_t a, wl_fixed_t v) {}
static void frame (void *d, struct wl_pointer *p) {}
static void source (void *d, struct wl_pointer *p, uint32_t s) {}
static void stop (void *d, struct wl_pointer *p, uint32_t time, uint32_t a) {}
static void discrete (void *d, struct wl_pointer *p, uint32_t a, int32_t n) {}
static const struct wl_pointer_listener pointer_l = { enter, leave, motion, button, axis, frame, source, stop, discrete };

static void keymap (void *d, struct wl_keyboard *k, uint32_t f, int fd, uint32_t size) { close (fd); }
static void kenter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) { keys_on = s; if (s) printf ("%s keyboard enter\n", name_of (s)); }
static void kleave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) { if (s) printf ("%s keyboard leave\n", name_of (s)); keys_on = NULL; }
static void key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state) {
  if (!keys_on) return;
  if (!state) return;
  printf ("%s key %u\n", name_of (keys_on), code);
  Top *t = top_of (keys_on); if (!t) return;
  switch (code) {
    case KEY_M: xdg_toplevel_set_maximized (t->w->t); break;
    case KEY_U: xdg_toplevel_unset_maximized (t->w->t); break;
    case KEY_F: xdg_toplevel_set_fullscreen (t->w->t, NULL); break;
    case KEY_G: xdg_toplevel_unset_fullscreen (t->w->t); break;
    case KEY_N: xdg_toplevel_set_minimized (t->w->t); break;
    case KEY_W: new_top ("new window", NULL, 300, 200); break;
    case KEY_D: new_top ("a dialog", t, 260, 160); break;
    case KEY_C: drop_top (t); break;
    case KEY_O: xdg_surface_set_window_geometry (t->w->x, -60, -60, t->width + 200, t->height + 200); wl_surface_commit (t->w->s); break;
    case KEY_S: xdg_toplevel_set_min_size (t->w->t, 200, 150); xdg_toplevel_set_max_size (t->w->t, 500, 350); wl_surface_commit (t->w->s); break;
    case KEY_E: printf ("exit with %d windows\n", ntops); exit (0);
    case KEY_X: printf ("abort\n"); fflush (stdout); abort ();
    case KEY_R: xdg_toplevel_set_parent (t->w->t, NULL); break;
    case KEY_B: printf ("%s state %dx%d%s\n", t->name, t->width, t->height, states_of (t->w->states)); break;
    default: break;
  }
}
static void mods (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t a, uint32_t b, uint32_t l, uint32_t g) {}
static void repeat (void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_l = { keymap, kenter, kleave, key, mods, repeat };

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); alarm (240);
  int more = 0;
  for (int i = 1; i < argc; i++) {
    if (!strcmp (argv[i], "--ssd")) ssd = 1; else if (!strcmp (argv[i], "--stubborn")) stubborn = 1; else if (!strcmp (argv[i], "--titles")) titles = 1;
    else if (!strcmp (argv[i], "--windows") && i + 1 < argc) more = atoi (argv[++i]);
  }
  c = open_conn (); if (!c->seat) return 1;
  wl_pointer_add_listener (wl_seat_get_pointer (c->seat), &pointer_l, NULL);
  wl_keyboard_add_listener (wl_seat_get_keyboard (c->seat), &keyboard_l, NULL);
  new_top ("stage", NULL, 640, 480); settle (c);
  static const char *odd[] = { "", "a very long title that goes on and on far past any bar that could hold it, really very long indeed", "\xd7\xa9\xd7\x9c\xd7\x95\xd7\x9d \xd7\xa2\xd7\x95\xd7\x9c\xd7\x9d", "\xe6\x97\xa5\xe6\x9c\xac\xe8\xaa\x9e\xe3\x81\xae\xe7\xaa\x93", "\xf0\x9f\x90\xa7 penguin" };
  for (int i = 0; i < more; i++) { char n[32]; snprintf (n, sizeof n, "window %d", i + 1); new_top (titles ? odd[i % 5] : n, NULL, 300, 200); settle (c); }
  printf ("stage ready\n");
  while (running && wl_display_dispatch (c->display) >= 0) {}
  printf ("stage ends, display error %d\n", wl_display_get_error (c->display));
  return 0;
}
