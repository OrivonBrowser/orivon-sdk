/* away: what a program sees of the clipboard before anybody pastes, and what it may do once the person is elsewhere. It
   prints each offer with its kinds. 6 s after its keyboard went it claims the clipboard with its last press. */
#include "window.h"
#include <poll.h>
static struct wl_data_device_manager *manager; static struct wl_data_device *device; static struct wl_data_offer *held;
static uint32_t pressed; static int gone_at = -1, clock_ms; static char kinds[400];
static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x336699); }
static void send_text (void *d, struct wl_data_source *s, const char *type, int32_t fd) { printf ("away: asked for %s\n", type); (void) !write (fd, "from-the-absent", 15); close (fd); }
static void cancelled (void *d, struct wl_data_source *s) { printf ("away: claim refused\n"); wl_data_source_destroy (s); }
static void target (void *d, struct wl_data_source *s, const char *type) {}
static const struct wl_data_source_listener source_listener = { target, send_text, cancelled };
static void offer_type (void *d, struct wl_data_offer *o, const char *type) { snprintf (kinds + strlen (kinds), sizeof kinds - strlen (kinds), " %s", type); }
static const struct wl_data_offer_listener offer_listener = { offer_type };
static void data_offer (void *d, struct wl_data_device *dd, struct wl_data_offer *o) { *kinds = 0; wl_data_offer_add_listener (o, &offer_listener, NULL); }
static void enter (void *d, struct wl_data_device *dd, uint32_t s, struct wl_surface *f, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {}
static void leave (void *d, struct wl_data_device *dd) {}
static void motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void drop (void *d, struct wl_data_device *dd) {}
static void selection (void *d, struct wl_data_device *dd, struct wl_data_offer *o) { held = o; printf ("away: selection%s\n", o ? kinds : " none"); }
static const struct wl_data_device_listener device_listener = { data_offer, enter, leave, motion, drop, selection };
static void claim (uint32_t serial) {
  struct wl_data_source *s = wl_data_device_manager_create_data_source (manager);
  wl_data_source_add_listener (s, &source_listener, NULL); wl_data_source_offer (s, "text/plain;charset=utf-8");
  wl_data_device_set_selection (device, s, serial); printf ("away: claims\n");
}
static void paste (void) {
  int ends[2]; char text[256]; size_t n = 0; ssize_t got;
  if (!held || pipe (ends)) { printf ("away: pasted nothing\n"); return; }
  wl_data_offer_receive (held, "text/plain;charset=utf-8", ends[1]); close (ends[1]); wl_display_flush (display);
  for (;;) { struct pollfd at = { ends[0], POLLIN, 0 }; if (poll (&at, 1, 3000) <= 0 || (got = read (ends[0], text + n, sizeof text - 1 - n)) <= 0) break; n += got; }
  close (ends[0]); text[n] = 0; printf ("away: pasted %s\n", text);
}
static void kk (void *d, struct wl_keyboard *k, uint32_t f, int32_t fd, uint32_t n) { close (fd); }
static void ke (void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *f, struct wl_array *a) { gone_at = -1; printf ("away: keyboard\n"); }
static void kl (void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *f) { gone_at = clock_ms; printf ("away: no keyboard\n"); }
static void kkey (void *d, struct wl_keyboard *k, uint32_t s, uint32_t t, uint32_t code, uint32_t state) {
  if (!state) return;
  pressed = s; printf ("away: key %u\n", code);
  if (code == 47) paste ();
}
static void kmod (void *d, struct wl_keyboard *k, uint32_t s, uint32_t a, uint32_t b, uint32_t c, uint32_t g) {}
static void krep (void *d, struct wl_keyboard *k, int32_t r, int32_t dl) {}
static const struct wl_keyboard_listener keys = { kk, ke, kl, kkey, kmod, krep };
static void bind_more (void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t v) { if (!strcmp (i, "wl_data_device_manager")) manager = wl_registry_bind (r, name, &wl_data_device_manager_interface, 1); }
static void unbind (void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener more = { bind_more, unbind };
int main (void) {
  open_window ("away");
  wl_registry_add_listener (wl_display_get_registry (display), &more, NULL); wl_display_roundtrip (display);
  if (!manager || !seat) { printf ("away: no clipboard\n"); return 1; }
  device = wl_data_device_manager_get_data_device (manager, seat); wl_data_device_add_listener (device, &device_listener, NULL);
  wl_keyboard_add_listener (wl_seat_get_keyboard (seat), &keys, NULL); wl_display_roundtrip (display); printf ("away: ready\n");
  while (running) {
    while (wl_display_prepare_read (display)) wl_display_dispatch_pending (display);
    wl_display_flush (display);
    struct pollfd p = { wl_display_get_fd (display), POLLIN, 0 };
    if (poll (&p, 1, 100) > 0) wl_display_read_events (display); else { wl_display_cancel_read (display); clock_ms += 100; }
    if (wl_display_dispatch_pending (display) < 0) return 1;
    if (gone_at >= 0 && clock_ms - gone_at >= 6000) { gone_at = -1; claim (pressed); }
  }
  return 0;
}
