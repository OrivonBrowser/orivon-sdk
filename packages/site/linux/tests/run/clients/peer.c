/* A window that copies and pastes, to be run twice: "c" offers "from <name>" as the selection, "v" reads the selection and prints
   it, "q" ends. The name is the first argument. */
#include "window.h"

static struct wl_data_device_manager *manager; static struct wl_data_device *device; static struct wl_data_offer *offered;
static const char *name; static uint32_t serial_key;

static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, name[0] == 'a' ? 0x2e3440 : 0x3b4252); }

static void target (void *d, struct wl_data_source *s, const char *type) {}
static void send_data (void *d, struct wl_data_source *s, const char *type, int32_t fd) {
  char text[64]; int n = snprintf (text, sizeof text, "from %s", name);
  if (write (fd, text, n) != n) perror ("write");
  close (fd);
}
static void cancelled (void *d, struct wl_data_source *s) { wl_data_source_destroy (s); }
static const struct wl_data_source_listener source_listener = { target, send_data, cancelled };

static void offer_type (void *d, struct wl_data_offer *o, const char *type) {}
static const struct wl_data_offer_listener offer_listener = { offer_type };
static void new_offer (void *d, struct wl_data_device *dev, struct wl_data_offer *o) { wl_data_offer_add_listener (o, &offer_listener, NULL); }
static void enter (void *d, struct wl_data_device *dev, uint32_t s, struct wl_surface *sf, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {}
static void leave (void *d, struct wl_data_device *dev) {}
static void motion (void *d, struct wl_data_device *dev, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void drop (void *d, struct wl_data_device *dev) {}
static void selection (void *d, struct wl_data_device *dev, struct wl_data_offer *o) { offered = o; }
static const struct wl_data_device_listener device_listener = { new_offer, enter, leave, motion, drop, selection };

static void paste (void) {
  int ends[2]; char text[64] = ""; ssize_t n, got = 0;
  if (!offered) { printf ("pasted: nothing\n"); return; }
  if (pipe (ends) != 0) { perror ("pipe"); return; }
  wl_data_offer_receive (offered, "text/plain;charset=utf-8", ends[1]);
  close (ends[1]);
  wl_display_roundtrip (display);
  while ((n = read (ends[0], text + got, sizeof text - 1 - got)) > 0) got += n;
  close (ends[0]);
  printf ("pasted: %.*s\n", (int) got, text);
}
static void copy (void) {
  struct wl_data_source *s = wl_data_device_manager_create_data_source (manager);
  wl_data_source_add_listener (s, &source_listener, NULL);
  wl_data_source_offer (s, "text/plain;charset=utf-8");
  wl_data_device_set_selection (device, s, serial_key);
  printf ("copied\n");
}

static void keymap (void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) { close (fd); }
static void kenter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) { printf ("focused\n"); }
static void kleave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) {}
static void key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state) {
  if (!state) return;
  serial_key = serial;
  if (code == 46) copy (); else if (code == 47) paste (); else if (code == 16) running = 0;
}
static void modifiers (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t a, uint32_t b, uint32_t c, uint32_t group) {}
static void repeat (void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, kenter, kleave, key, modifiers, repeat };

static void more (void *d, struct wl_registry *r, uint32_t id, const char *interface, uint32_t version) {
  if (!strcmp (interface, "wl_data_device_manager")) manager = wl_registry_bind (r, id, &wl_data_device_manager_interface, 1);
}
static const struct wl_registry_listener more_listener = { more, global_remove };

int main (int argc, char **argv) {
  name = argc > 1 ? argv[1] : "a";
  open_window (name);
  wl_registry_add_listener (wl_display_get_registry (display), &more_listener, NULL);
  wl_display_roundtrip (display);
  if (!seat || !manager) { fprintf (stderr, "no seat or no data device\n"); return 1; }
  device = wl_data_device_manager_get_data_device (manager, seat);
  wl_data_device_add_listener (device, &device_listener, NULL);
  wl_keyboard_add_listener (wl_seat_get_keyboard (seat), &keyboard_listener, NULL);
  while (running && wl_display_dispatch (display) >= 0) {}
  return 0;
}
