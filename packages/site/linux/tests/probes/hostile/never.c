/* never: a program that owns the selection after a key and never writes what is asked of it, answers no frame and no
   D-Bus call. The page copies from it, and must give up by itself; its windows and keys go on. */
#include "window.h"
#include <poll.h>
static struct wl_data_device_manager *manager; static struct wl_data_device *device; static int asked;
static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x503020); }
static void target (void *d, struct wl_data_source *s, const char *m) {}
static void send_to (void *d, struct wl_data_source *s, const char *mime, int32_t fd) { asked++; printf ("never: asked for %s, not answered (%d)\n", mime, asked); }
static void cancelled (void *d, struct wl_data_source *s) { printf ("never: the selection was taken away\n"); }
static const struct wl_data_source_listener source_listener = { target, send_to, cancelled };
static void kk (void *d, struct wl_keyboard *k, uint32_t f, int32_t fd, uint32_t n) { close (fd); }
static void ke (void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *sf, struct wl_array *a) {}
static void kl (void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *sf) {}
static void kkey (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t t, uint32_t code, uint32_t state) {
  if (!state) return;
  printf ("never: key %u\n", code);
  struct wl_data_source *source = wl_data_device_manager_create_data_source (manager);
  wl_data_source_add_listener (source, &source_listener, NULL);
  wl_data_source_offer (source, "text/plain;charset=utf-8"); wl_data_source_offer (source, "text/plain");
  wl_data_device_set_selection (device, source, serial);
}
static void kmod (void *d, struct wl_keyboard *k, uint32_t s, uint32_t a, uint32_t b, uint32_t c, uint32_t g) {}
static void krep (void *d, struct wl_keyboard *k, int32_t r, int32_t dl) {}
static const struct wl_keyboard_listener keys = { kk, ke, kl, kkey, kmod, krep };
static void bind (void *d, struct wl_registry *r, uint32_t name, const char *iface, uint32_t v) {
  if (!strcmp (iface, "wl_data_device_manager")) manager = wl_registry_bind (r, name, &wl_data_device_manager_interface, 3);
}
static void unbind (void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener more = { bind, unbind };
int main (void) {
  open_window ("never");
  struct wl_registry *r = wl_display_get_registry (display); wl_registry_add_listener (r, &more, NULL);
  wl_display_roundtrip (display);
  if (!manager || !seat) { printf ("never: no clipboard\n"); return 1; }
  device = wl_data_device_manager_get_data_device (manager, seat);
  wl_keyboard_add_listener (wl_seat_get_keyboard (seat), &keys, NULL);
  while (running && wl_display_dispatch (display) >= 0) ;
  return 0;
}
