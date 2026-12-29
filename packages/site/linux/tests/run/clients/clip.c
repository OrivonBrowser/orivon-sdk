/* The clipboard of a Wayland program: "c" copies "from-wayland", "p" prints what the clipboard holds. */
#include "window.h"
#include <poll.h>

static struct wl_data_device_manager *manager;
static struct wl_data_device *device;
static struct wl_data_offer *held;
static uint32_t last_serial;

static void draw (uint32_t *pixels, int w, int h) { rect (pixels, w, h, 0, 0, w, h, 0x336699); }

static void send_text (void *d, struct wl_data_source *s, const char *type, int32_t fd) { (void) !write (fd, "from-wayland", 12); close (fd); }
static void cancelled (void *d, struct wl_data_source *s) { wl_data_source_destroy (s); }
static void target (void *d, struct wl_data_source *s, const char *type) {}
static void dnd_drop (void *d, struct wl_data_source *s) {}
static void dnd_finished (void *d, struct wl_data_source *s) {}
static void action (void *d, struct wl_data_source *s, uint32_t a) {}
static const struct wl_data_source_listener source_listener = { target, send_text, cancelled, dnd_drop, dnd_finished, action };

static void offer_type (void *d, struct wl_data_offer *o, const char *type) {}
static void source_actions (void *d, struct wl_data_offer *o, uint32_t a) {}
static void offer_action (void *d, struct wl_data_offer *o, uint32_t a) {}
static const struct wl_data_offer_listener offer_listener = { offer_type, source_actions, offer_action };

static void data_offer (void *d, struct wl_data_device *dd, struct wl_data_offer *o) { wl_data_offer_add_listener (o, &offer_listener, NULL); }
static void enter (void *d, struct wl_data_device *dd, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {}
static void leave (void *d, struct wl_data_device *dd) {}
static void motion (void *d, struct wl_data_device *dd, uint32_t time, wl_fixed_t x, wl_fixed_t y) {}
static void drop (void *d, struct wl_data_device *dd) {}
static void selection (void *d, struct wl_data_device *dd, struct wl_data_offer *o) { held = o; }
static const struct wl_data_device_listener device_listener = { data_offer, enter, leave, motion, drop, selection };

static void paste (void) {
  int ends[2]; char text[256]; size_t length = 0; ssize_t got;
  if (!held || pipe (ends) != 0) { printf ("pasted nothing\n"); return; }
  wl_data_offer_receive (held, "text/plain;charset=utf-8", ends[1]);
  close (ends[1]); wl_display_flush (display);
  for (;;) {
    struct pollfd at = { ends[0], POLLIN, 0 };
    if (poll (&at, 1, 3000) <= 0 || (got = read (ends[0], text + length, sizeof text - 1 - length)) <= 0) break;
    length += (size_t) got;
  }
  close (ends[0]); text[length] = 0; printf ("pasted %s\n", text);
}

static void keymap (void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) { close (fd); }
static void kenter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) { last_serial = serial; printf ("focus\n"); }
static void kleave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) {}
static void key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state) {
  if (!state) return;
  if (code == 46) {
    struct wl_data_source *source = wl_data_device_manager_create_data_source (manager);
    wl_data_source_add_listener (source, &source_listener, NULL);
    wl_data_source_offer (source, "text/plain;charset=utf-8");
    wl_data_device_set_selection (device, source, serial);
    printf ("copied\n");
  } else if (code == 25) paste ();
}
static void modifiers (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t down, uint32_t latched, uint32_t locked, uint32_t group) {}
static void repeat (void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, kenter, kleave, key, modifiers, repeat };

static void found (void *d, struct wl_registry *r, uint32_t name, const char *interface, uint32_t version) {
  if (!strcmp (interface, "wl_data_device_manager")) manager = wl_registry_bind (r, name, &wl_data_device_manager_interface, 3);
}
static const struct wl_registry_listener found_listener = { found, global_remove };

int main (void) {
  open_window ("clip");
  struct wl_registry *registry = wl_display_get_registry (display);
  wl_registry_add_listener (registry, &found_listener, NULL);
  wl_display_roundtrip (display);
  if (!manager || !seat) { fprintf (stderr, "no clipboard\n"); return 1; }
  device = wl_data_device_manager_get_data_device (manager, seat);
  wl_data_device_add_listener (device, &device_listener, NULL);
  wl_keyboard_add_listener (wl_seat_get_keyboard (seat), &keyboard_listener, NULL);
  xdg_toplevel_unset_maximized (toplevel);
  wl_display_roundtrip (display);
  width = 300; height = 200;
  redraw ();
  while (running && wl_display_dispatch (display) != -1) {}
  return 0;
}
