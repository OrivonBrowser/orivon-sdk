// The time each of a program's first frames is told, beside the clock the program reads as it is told: they are one clock,
// from the first frame on.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include "xdg-shell-client-protocol.h"

enum { WIDTH = 320, HEIGHT = 240, FRAMES = 8 };
static struct wl_compositor *compositor;
static struct wl_shm *shm;
static struct xdg_wm_base *base;
static struct wl_surface *surface;
static struct wl_buffer *buffer;
static uint32_t begun;
static int seen, wrong;

static uint32_t now (void) {
  struct timespec t;
  clock_gettime (CLOCK_MONOTONIC, &t);
  return (uint32_t) (t.tv_sec * 1000ull + t.tv_nsec / 1000000);
}

static void draw (void);
static void done (void *data, struct wl_callback *callback, uint32_t time) {
  uint32_t at = now ();
  // A second: Weston without a screen tells a time up to 65 ms old. Another clock is years away.
  int right = abs ((int32_t) (at - time)) < 1000;
  wl_callback_destroy (callback);
  printf ("%s first-frames.%d told %u, now %u, began %u\n", right ? "ok" : "not ok", ++seen, time, at, begun);
  fflush (stdout);
  wrong += !right;
  if (seen < FRAMES) draw ();
}
static const struct wl_callback_listener frame = { done };

static void draw (void) {
  wl_callback_add_listener (wl_surface_frame (surface), &frame, NULL);
  wl_surface_attach (surface, buffer, 0, 0);
  wl_surface_damage_buffer (surface, 0, 0, WIDTH, HEIGHT);
  wl_surface_commit (surface);
}

static void ping (void *data, struct xdg_wm_base *wm, uint32_t serial) { xdg_wm_base_pong (wm, serial); }
static const struct xdg_wm_base_listener pings = { ping };
static void configured (void *data, struct xdg_surface *xdg, uint32_t serial) {
  static int drawn;
  xdg_surface_ack_configure (xdg, serial);
  if (!drawn++) draw ();
}
static const struct xdg_surface_listener configures = { configured };

static void global (void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
  if (!strcmp (interface, "wl_compositor")) compositor = wl_registry_bind (registry, name, &wl_compositor_interface, 4);
  if (!strcmp (interface, "wl_shm")) shm = wl_registry_bind (registry, name, &wl_shm_interface, 1);
  if (!strcmp (interface, "xdg_wm_base")) base = wl_registry_bind (registry, name, &xdg_wm_base_interface, 1);
}
static void gone (void *data, struct wl_registry *registry, uint32_t name) {}
static const struct wl_registry_listener globals = { global, gone };

int main (void) {
  begun = now ();
  struct wl_display *display = wl_display_connect (NULL);
  if (display == NULL) { puts ("not ok first-frames.connect"); return 1; }
  wl_registry_add_listener (wl_display_get_registry (display), &globals, NULL);
  wl_display_roundtrip (display);
  xdg_wm_base_add_listener (base, &pings, NULL);
  char name[] = "/tmp/first-frames-XXXXXX";
  int fd = memfd_create ("first-frames", 0);
  if (fd < 0) fd = mkstemp (name);
  if (fd < 0 || ftruncate (fd, WIDTH * HEIGHT * 4) != 0) { puts ("not ok first-frames.memory"); return 1; }
  uint32_t *pixels = mmap (NULL, WIDTH * HEIGHT * 4, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  for (int i = 0; i < WIDTH * HEIGHT; i++) pixels[i] = 0x3060a0;
  struct wl_shm_pool *pool = wl_shm_create_pool (shm, fd, WIDTH * HEIGHT * 4);
  buffer = wl_shm_pool_create_buffer (pool, 0, WIDTH, HEIGHT, WIDTH * 4, WL_SHM_FORMAT_XRGB8888);
  surface = wl_compositor_create_surface (compositor);
  struct xdg_surface *xdg = xdg_wm_base_get_xdg_surface (base, surface);
  xdg_surface_add_listener (xdg, &configures, NULL);
  xdg_surface_get_toplevel (xdg);
  wl_surface_commit (surface);
  while (seen < FRAMES && wl_display_dispatch (display) != -1) {}
  return wrong > 0;
}
