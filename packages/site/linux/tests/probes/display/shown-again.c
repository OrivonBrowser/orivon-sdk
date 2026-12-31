// A first window (blue) under a second that is maximized (red), hidden and shown again: it is on top, or the other covers it whole.
// Prints a line as each is done; the last picture is blue.
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <wayland-client.h>
#include "xdg-shell-client-protocol.h"

struct window { struct wl_surface *surface; struct xdg_surface *xdg; struct xdg_toplevel *top; uint32_t colour; int width, height, ready; };
static struct wl_compositor *compositor;
static struct wl_shm *shm;
static struct xdg_wm_base *base;
static struct wl_display *display;

static void ping (void *data, struct xdg_wm_base *wm, uint32_t serial) { xdg_wm_base_pong (wm, serial); }
static const struct xdg_wm_base_listener pings = { ping };
static void configured (void *data, struct xdg_surface *xdg, uint32_t serial) { xdg_surface_ack_configure (xdg, serial); ((struct window *) data)->ready = 1; }
static const struct xdg_surface_listener configures = { configured };
static void sized (void *data, struct xdg_toplevel *top, int32_t width, int32_t height, struct wl_array *states) {
  struct window *w = data;
  w->width = width > 0 ? width : 300;
  w->height = height > 0 ? height : 200;
}
static void closed (void *data, struct xdg_toplevel *top) {}
static const struct xdg_toplevel_listener sizes = { sized, closed };
static void global (void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
  if (!strcmp (interface, "wl_compositor")) compositor = wl_registry_bind (registry, name, &wl_compositor_interface, 4);
  if (!strcmp (interface, "wl_shm")) shm = wl_registry_bind (registry, name, &wl_shm_interface, 1);
  if (!strcmp (interface, "xdg_wm_base")) base = wl_registry_bind (registry, name, &xdg_wm_base_interface, 1);
}
static void gone (void *data, struct wl_registry *registry, uint32_t name) {}
static const struct wl_registry_listener globals = { global, gone };

static void show (struct window *w) {
  w->ready = 0;
  wl_surface_commit (w->surface);
  while (!w->ready && wl_display_roundtrip (display) != -1) {}
  int size = w->width * w->height * 4, fd = memfd_create ("shown-again", 0);
  ftruncate (fd, size);
  uint32_t *pixels = mmap (NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  for (int i = 0; i < size / 4; i++) pixels[i] = i % w->width < 8 ? 0xffffff : w->colour;   // a stripe: one flat colour is no picture yet to the harness
  struct wl_shm_pool *pool = wl_shm_create_pool (shm, fd, size);
  wl_surface_attach (w->surface, wl_shm_pool_create_buffer (pool, 0, w->width, w->height, w->width * 4, WL_SHM_FORMAT_XRGB8888), 0, 0);
  wl_surface_damage_buffer (w->surface, 0, 0, w->width, w->height);
  wl_surface_commit (w->surface);
  wl_display_roundtrip (display);
}
static void make (struct window *w) {
  w->surface = wl_compositor_create_surface (compositor);
  w->xdg = xdg_wm_base_get_xdg_surface (base, w->surface);
  xdg_surface_add_listener (w->xdg, &configures, w);
  w->top = xdg_surface_get_toplevel (w->xdg);
  xdg_toplevel_add_listener (w->top, &sizes, w);
}

int main (void) {
  static struct window first = { .colour = 0x2040c0 }, second = { .colour = 0xc03020 };
  display = wl_display_connect (NULL);
  wl_registry_add_listener (wl_display_get_registry (display), &globals, NULL);
  wl_display_roundtrip (display);
  xdg_wm_base_add_listener (base, &pings, NULL);
  make (&first);
  show (&first);
  make (&second);
  xdg_toplevel_set_maximized (second.top);
  show (&second);
  puts ("second shown"); fflush (stdout);
  sleep (2);
  wl_surface_attach (first.surface, NULL, 0, 0);
  wl_surface_commit (first.surface);
  wl_display_roundtrip (display);
  show (&first);
  puts ("first shown again"); fflush (stdout);
  while (wl_display_dispatch (display) != -1) {}
  return 0;
}
