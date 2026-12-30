/* seatlog: says every event of the seat and of the input extensions, one a line, the same on Linux and in the tab.
   Flags: --ver N (wl_seat version), --shape N (cursor shape on enter), --cursor WxH:HX,HY[:SCALE] | --cursor-hide |
   --cursor-anim, --relative, --lock[=oneshot] / --confine[=oneshot] (made on the first click), --region X,Y,W,H,
   --no-touch (no wl_touch is asked for), --text (text-input-v3 enabled while focused), --gestures, --quiet-motion.
   Keys F1..F4 while focused: F1 destroys the constraint, F2 disables text input, F3 releases and asks again for the
   devices, F4 destroys and remakes the cursor surface. */
#define _GNU_SOURCE
#include <locale.h>
#include <time.h>
#include <xkbcommon/xkbcommon.h>
#include "window.h"
#include "cursor-shape-client-protocol.h"
#include "tablet-client-protocol.h"
#include "text-input-client-protocol.h"
#include "constraints-client-protocol.h"
#include "relative-client-protocol.h"
#include "gestures-client-protocol.h"

static struct wp_cursor_shape_manager_v1 *shapes; static struct wp_cursor_shape_device_v1 *shape_device;
static struct zwp_text_input_manager_v3 *texts; static struct zwp_text_input_v3 *text;
static struct zwp_pointer_constraints_v1 *constraints; static struct zwp_locked_pointer_v1 *locked; static struct zwp_confined_pointer_v1 *confined;
static struct zwp_relative_pointer_manager_v1 *relatives; static struct zwp_pointer_gestures_v1 *gestures;
static struct wl_pointer *pointer; static struct wl_keyboard *keyboard; static struct wl_touch *touchdev;
static struct wl_surface *cursor_surface;
static struct xkb_context *xkb; static struct xkb_keymap *map; static struct xkb_state *state;
static int seat_version = 9, seat_has = 0;
static int shape = 0, cw = 0, ch = 0, chx = 0, chy = 0, cscale = 1, chide = 0, relative = 0, want_text = 0, want_gestures = 0, quiet = 0, no_touch = 0;
static int lock_life = 0, confine_life = 0, have_region = 0, rx, ry, rw, rh;
static double px, py;

static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x2e3440); rect (p, w, h, 40, 40, w - 80, 60, 0xeceff4); }
static void draw_cursor (uint32_t *p, int w, int h) {
  rect (p, w, h, 0, 0, w, h, 0xff0000);
  rect (p, w, h, 0, 0, w / 2, h / 2, 0x00ff00);
}

/* An animated cursor: each frame done draws the next picture, as libwayland-cursor users do. */
static int canim = 0, cframes = 0;
static void cursor_done (void *d, struct wl_callback *cb, uint32_t t);
static const struct wl_callback_listener cursor_listener = { cursor_done };
static void cursor_next (void) {
  wl_callback_add_listener (wl_surface_frame (cursor_surface), &cursor_listener, NULL);
  show (cursor_surface, cw, ch, cframes & 1 ? draw : draw_cursor);
}
static void cursor_done (void *d, struct wl_callback *cb, uint32_t t) {
  wl_callback_destroy (cb);
  if (++cframes % 10 == 0) printf ("cursor.frames %d\n", cframes);
  if (cursor_surface && cframes < 60) cursor_next ();
}

/* pointer */
static void set_cursor (uint32_t serial) {
  if (shape && shape_device) { wp_cursor_shape_device_v1_set_shape (shape_device, serial, shape); printf ("set_shape %d\n", shape); }
  if (chide) { wl_pointer_set_cursor (pointer, serial, NULL, 0, 0); printf ("set_cursor hidden\n"); }
  if (cw) {
    if (!cursor_surface) cursor_surface = wl_compositor_create_surface (compositor);
    wl_pointer_set_cursor (pointer, serial, cursor_surface, chx, chy);
    if (cscale > 1) wl_surface_set_buffer_scale (cursor_surface, cscale);
    if (canim) cursor_next (); else show (cursor_surface, cw * cscale, ch * cscale, draw_cursor);
    printf ("set_cursor %dx%d hot %d,%d scale %d\n", cw, ch, chx, chy, cscale);
  }
}
static void constrain (void);
static void p_enter (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) {
  px = wl_fixed_to_double (x); py = wl_fixed_to_double (y); printf ("p.enter %.0f %.0f\n", px, py); set_cursor (serial);
}
static void p_leave (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) { printf ("p.leave\n"); }
static void p_motion (void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y) {
  px = wl_fixed_to_double (x); py = wl_fixed_to_double (y); if (!quiet) printf ("p.motion %.0f %.0f\n", px, py);
}
static void p_button (void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t b, uint32_t st) {
  printf ("p.button %u %s %.0f %.0f\n", b, st ? "down" : "up", px, py);
  if (st && (lock_life || confine_life) && !locked && !confined) constrain ();
}
static void p_axis (void *d, struct wl_pointer *p, uint32_t time, uint32_t a, wl_fixed_t v) { printf ("p.axis %u %.2f\n", a, wl_fixed_to_double (v)); }
static void p_frame (void *d, struct wl_pointer *p) { if (!quiet) printf ("p.frame\n"); }
static void p_source (void *d, struct wl_pointer *p, uint32_t s) { printf ("p.axis_source %u\n", s); }
static void p_stop (void *d, struct wl_pointer *p, uint32_t time, uint32_t a) { printf ("p.axis_stop %u\n", a); }
static void p_discrete (void *d, struct wl_pointer *p, uint32_t a, int32_t n) { printf ("p.axis_discrete %u %d\n", a, n); }
static void p_value120 (void *d, struct wl_pointer *p, uint32_t a, int32_t n) { printf ("p.axis_value120 %u %d\n", a, n); }
static void p_direction (void *d, struct wl_pointer *p, uint32_t a, uint32_t n) { printf ("p.axis_relative_direction %u %u\n", a, n); }
static const struct wl_pointer_listener pointer_listener = { p_enter, p_leave, p_motion, p_button, p_axis, p_frame, p_source, p_stop, p_discrete, p_value120, p_direction };

/* constraints, relative, gestures */
static void locked_ev (void *d, struct zwp_locked_pointer_v1 *l) { printf ("locked\n"); }
static void unlocked_ev (void *d, struct zwp_locked_pointer_v1 *l) { printf ("unlocked\n"); }
static const struct zwp_locked_pointer_v1_listener locked_listener = { locked_ev, unlocked_ev };
static void confined_ev (void *d, struct zwp_confined_pointer_v1 *l) { printf ("confined\n"); }
static void unconfined_ev (void *d, struct zwp_confined_pointer_v1 *l) { printf ("unconfined\n"); }
static const struct zwp_confined_pointer_v1_listener confined_listener = { confined_ev, unconfined_ev };
static void constrain (void) {
  struct wl_region *region = NULL;
  if (have_region) { region = wl_compositor_create_region (compositor); wl_region_add (region, rx, ry, rw, rh); }
  if (lock_life) {
    locked = zwp_pointer_constraints_v1_lock_pointer (constraints, surface, pointer, region, lock_life);
    zwp_locked_pointer_v1_add_listener (locked, &locked_listener, NULL); printf ("asked lock\n");
  } else {
    confined = zwp_pointer_constraints_v1_confine_pointer (constraints, surface, pointer, region, confine_life);
    zwp_confined_pointer_v1_add_listener (confined, &confined_listener, NULL); printf ("asked confine\n");
  }
  if (region) wl_region_destroy (region);
  wl_surface_commit (surface);
}
static void rel_motion (void *d, struct zwp_relative_pointer_v1 *r, uint32_t hi, uint32_t lo, wl_fixed_t dx, wl_fixed_t dy, wl_fixed_t ux, wl_fixed_t uy) {
  printf ("relative %.0f %.0f unaccel %.0f %.0f\n", wl_fixed_to_double (dx), wl_fixed_to_double (dy), wl_fixed_to_double (ux), wl_fixed_to_double (uy));
}
static const struct zwp_relative_pointer_v1_listener relative_listener = { rel_motion };

/* keyboard */
static void k_keymap (void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) {
  char *s = mmap (NULL, size, PROT_READ, MAP_PRIVATE, fd, 0);
  if (s == MAP_FAILED) { printf ("k.keymap unmappable\n"); close (fd); return; }
  xkb_keymap_unref (map); xkb_state_unref (state);
  map = xkb_keymap_new_from_string (xkb, s, XKB_KEYMAP_FORMAT_TEXT_V1, XKB_KEYMAP_COMPILE_NO_FLAGS);
  state = map ? xkb_state_new (map) : NULL;
  printf ("k.keymap %u %s\n", format, map ? "compiled" : "REFUSED");
  munmap (s, size); close (fd);
}
static void k_enter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) {
  printf ("k.enter");
  uint32_t *key; wl_array_for_each (key, keys) printf (" %u", *key);
  printf ("\n");
  if (text) { zwp_text_input_v3_enable (text); zwp_text_input_v3_set_cursor_rectangle (text, 100, 120, 2, 18); zwp_text_input_v3_commit (text); }
}
static void k_leave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) { printf ("k.leave\n"); }
static void k_key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t st) {
  char name[64] = "-", utf8[64] = "";
  if (state) {
    xkb_keysym_get_name (xkb_state_key_get_one_sym (state, code + 8), name, sizeof name);
    xkb_state_key_get_utf8 (state, code + 8, utf8, sizeof utf8);
  }
  printf ("k.key %u %s sym %s utf8", code, st ? "down" : "up", name);
  for (unsigned char *c = (unsigned char *) utf8; *c; c++) printf (" %02x", *c);
  printf ("\n");
  if (!st) return;
  if (code == 59) { if (locked) { zwp_locked_pointer_v1_destroy (locked); locked = NULL; printf ("destroyed lock\n"); }
    if (confined) { zwp_confined_pointer_v1_destroy (confined); confined = NULL; printf ("destroyed confine\n"); } }
  if (code == 60 && text) { zwp_text_input_v3_disable (text); zwp_text_input_v3_commit (text); printf ("text disabled\n"); }
  if (code == 61 && pointer) { wl_pointer_release (pointer); pointer = wl_seat_get_pointer (seat); wl_pointer_add_listener (pointer, &pointer_listener, NULL); printf ("pointer again\n"); }
  if (code == 62 && cursor_surface) { wl_surface_destroy (cursor_surface); cursor_surface = NULL; printf ("cursor destroyed\n"); }
}
static void k_modifiers (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t down, uint32_t latched, uint32_t locked_mods, uint32_t group) {
  if (state) xkb_state_update_mask (state, down, latched, locked_mods, 0, 0, group);
  printf ("k.modifiers %u %u %u %u\n", down, latched, locked_mods, group);
}
static void k_repeat (void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) { printf ("k.repeat_info %d %d\n", rate, delay); }
static const struct wl_keyboard_listener keyboard_listener = { k_keymap, k_enter, k_leave, k_key, k_modifiers, k_repeat };

/* touch */
static void t_down (void *d, struct wl_touch *t, uint32_t serial, uint32_t time, struct wl_surface *s, int32_t id, wl_fixed_t x, wl_fixed_t y) {
  printf ("t.down %d %.0f %.0f\n", id, wl_fixed_to_double (x), wl_fixed_to_double (y));
}
static void t_up (void *d, struct wl_touch *t, uint32_t serial, uint32_t time, int32_t id) { printf ("t.up %d\n", id); }
static void t_motion (void *d, struct wl_touch *t, uint32_t time, int32_t id, wl_fixed_t x, wl_fixed_t y) {
  printf ("t.motion %d %.0f %.0f\n", id, wl_fixed_to_double (x), wl_fixed_to_double (y));
}
static void t_frame (void *d, struct wl_touch *t) { printf ("t.frame\n"); }
static void t_cancel (void *d, struct wl_touch *t) { printf ("t.cancel\n"); }
static void t_shape (void *d, struct wl_touch *t, int32_t id, wl_fixed_t a, wl_fixed_t b) {}
static void t_orientation (void *d, struct wl_touch *t, int32_t id, wl_fixed_t a) {}
static const struct wl_touch_listener touch_listener = { t_down, t_up, t_motion, t_frame, t_cancel, t_shape, t_orientation };

/* text input */
static uint32_t done_count;
static void x_enter (void *d, struct zwp_text_input_v3 *t, struct wl_surface *s) { printf ("x.enter\n"); }
static void x_leave (void *d, struct zwp_text_input_v3 *t, struct wl_surface *s) { printf ("x.leave\n"); }
static void x_preedit (void *d, struct zwp_text_input_v3 *t, const char *s, int32_t a, int32_t b) { printf ("x.preedit [%s] %d %d\n", s ? s : "", a, b); }
static void x_commit (void *d, struct zwp_text_input_v3 *t, const char *s) { printf ("x.commit [%s]\n", s ? s : ""); }
static void x_delete (void *d, struct zwp_text_input_v3 *t, uint32_t a, uint32_t b) { printf ("x.delete %u %u\n", a, b); }
static void x_done (void *d, struct zwp_text_input_v3 *t, uint32_t serial) { printf ("x.done %u\n", serial); done_count++; }
static const struct zwp_text_input_v3_listener text_listener = { x_enter, x_leave, x_preedit, x_commit, x_delete, x_done };

static void caps (void *d, struct wl_seat *s, uint32_t c) {
  printf ("seat.capabilities %u\n", c); seat_has = c;
  if ((c & 1) && !pointer) {
    pointer = wl_seat_get_pointer (seat); wl_pointer_add_listener (pointer, &pointer_listener, NULL);
    if (shapes) shape_device = wp_cursor_shape_manager_v1_get_pointer (shapes, pointer);
    if (relative) zwp_relative_pointer_v1_add_listener (zwp_relative_pointer_manager_v1_get_relative_pointer (relatives, pointer), &relative_listener, NULL);
    if (want_gestures && gestures) {
      zwp_pointer_gestures_v1_get_swipe_gesture (gestures, pointer); zwp_pointer_gestures_v1_get_pinch_gesture (gestures, pointer);
      if (zwp_pointer_gestures_v1_get_version (gestures) >= 3) zwp_pointer_gestures_v1_get_hold_gesture (gestures, pointer);
    }
  }
  if ((c & 2) && !keyboard) { keyboard = wl_seat_get_keyboard (seat); wl_keyboard_add_listener (keyboard, &keyboard_listener, NULL); }
  if ((c & 4) && !touchdev && !no_touch) { touchdev = wl_seat_get_touch (seat); wl_touch_add_listener (touchdev, &touch_listener, NULL); }
}
static void seat_name (void *d, struct wl_seat *s, const char *n) { printf ("seat.name %s\n", n); }
static const struct wl_seat_listener seat_listener = { caps, seat_name };

static void more (void *data, struct wl_registry *registry, uint32_t name, const char *i, uint32_t v) {
  if (!strcmp (i, "wl_seat")) { if (seat) wl_seat_destroy (seat); seat = wl_registry_bind (registry, name, &wl_seat_interface, v < seat_version ? v : seat_version); wl_seat_add_listener (seat, &seat_listener, NULL); printf ("global wl_seat %u\n", v); }
  else if (!strcmp (i, "wp_cursor_shape_manager_v1")) shapes = wl_registry_bind (registry, name, &wp_cursor_shape_manager_v1_interface, v);
  else if (!strcmp (i, "zwp_text_input_manager_v3")) texts = wl_registry_bind (registry, name, &zwp_text_input_manager_v3_interface, 1);
  else if (!strcmp (i, "zwp_pointer_constraints_v1")) constraints = wl_registry_bind (registry, name, &zwp_pointer_constraints_v1_interface, 1);
  else if (!strcmp (i, "zwp_relative_pointer_manager_v1")) relatives = wl_registry_bind (registry, name, &zwp_relative_pointer_manager_v1_interface, 1);
  else if (!strcmp (i, "zwp_pointer_gestures_v1")) gestures = wl_registry_bind (registry, name, &zwp_pointer_gestures_v1_interface, v < 3 ? v : 3);
}
static void more_gone (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener more_listener = { more, more_gone };

int main (int argc, char **argv) {
  setlocale (LC_ALL, "");
  for (int i = 1; i < argc; i++) {
    const char *a = argv[i];
    if (!strcmp (a, "--ver")) seat_version = atoi (argv[++i]);
    else if (!strcmp (a, "--shape")) shape = atoi (argv[++i]);
    else if (!strcmp (a, "--cursor")) { if (sscanf (argv[++i], "%dx%d:%d,%d:%d", &cw, &ch, &chx, &chy, &cscale) < 4) return 2; }
    else if (!strcmp (a, "--cursor-hide")) chide = 1;
    else if (!strcmp (a, "--cursor-anim")) canim = 1;
    else if (!strcmp (a, "--relative")) relative = 1;
    else if (!strcmp (a, "--text")) want_text = 1;
    else if (!strcmp (a, "--gestures")) want_gestures = 1;
    else if (!strcmp (a, "--quiet-motion")) quiet = 1;
    else if (!strcmp (a, "--no-touch")) no_touch = 1;
    else if (!strcmp (a, "--lock")) lock_life = 2;
    else if (!strcmp (a, "--lock=oneshot")) lock_life = 1;
    else if (!strcmp (a, "--confine")) confine_life = 2;
    else if (!strcmp (a, "--confine=oneshot")) confine_life = 1;
    else if (!strcmp (a, "--region")) { if (sscanf (argv[++i], "%d,%d,%d,%d", &rx, &ry, &rw, &rh) == 4) have_region = 1; }
  }
  xkb = xkb_context_new (XKB_CONTEXT_NO_FLAGS);
  open_window ("seatlog");
  struct wl_registry *registry = wl_display_get_registry (display);
  wl_registry_add_listener (registry, &more_listener, NULL);
  wl_display_roundtrip (display);
  if (!seat) { fprintf (stderr, "no seat\n"); return 1; }
  if (want_text && texts) { text = zwp_text_input_manager_v3_get_text_input (texts, seat); zwp_text_input_v3_add_listener (text, &text_listener, NULL); }
  wl_display_roundtrip (display);
  printf ("ready\n");
  while (running && wl_display_dispatch (display) >= 0) {}
  printf ("ended %d\n", wl_display_get_error (display));
  return 0;
}
