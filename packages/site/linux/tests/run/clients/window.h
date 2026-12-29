/* A toplevel on shared memory, for the test clients: it draws when the compositor asks for a size or the client's state
   changes, and at no other time. Each client includes this once and gives draw(). */
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <wayland-client.h>
#include "xdg-shell-client-protocol.h"

static struct wl_display *display; static struct wl_compositor *compositor; static struct wl_shm *shm; static struct wl_seat *seat; static struct xdg_wm_base *wm;
static struct wl_surface *surface; static struct xdg_surface *xsurface; static struct xdg_toplevel *toplevel;
static int width = 640, height = 480, running = 1, configured;
static void draw (uint32_t *pixels, int w, int h);

/* The memory stays mapped until the compositor has read it. */
struct mapping { void *pixels; size_t size; };
static void release (void *data, struct wl_buffer *buffer) {
  struct mapping *m = data;
  munmap (m->pixels, m->size); free (m); wl_buffer_destroy (buffer);
}
static const struct wl_buffer_listener buffer_listener = { release };

/* A buffer of its own for each picture, filled by paint and given to the surface. */
static void show (struct wl_surface *s, int w, int h, void (*paint) (uint32_t *, int, int)) {
  size_t size = (size_t) w * h * 4;
  int fd = memfd_create ("pixels", MFD_CLOEXEC);
  if (fd < 0 || ftruncate (fd, size) < 0) { perror ("memfd"); exit (1); }
  uint32_t *pixels = mmap (NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  if (pixels == MAP_FAILED) { perror ("mmap"); exit (1); }
  paint (pixels, w, h);
  struct wl_shm_pool *pool = wl_shm_create_pool (shm, fd, size);
  struct wl_buffer *buffer = wl_shm_pool_create_buffer (pool, 0, w, h, w * 4, WL_SHM_FORMAT_XRGB8888);
  struct mapping *m = malloc (sizeof *m); *m = (struct mapping) { pixels, size };
  wl_buffer_add_listener (buffer, &buffer_listener, m);
  wl_shm_pool_destroy (pool); close (fd);
  wl_surface_attach (s, buffer, 0, 0); wl_surface_damage_buffer (s, 0, 0, w, h); wl_surface_commit (s);
}
static void redraw (void) { show (surface, width, height, draw); }
static void rect (uint32_t *p, int w, int h, int x, int y, int rw, int rh, uint32_t color) {
  for (int j = y < 0 ? 0 : y; j < y + rh && j < h; j++) for (int i = x < 0 ? 0 : x; i < x + rw && i < w; i++) p[j * w + i] = color;
}

static void ping (void *data, struct xdg_wm_base *base, uint32_t serial) { xdg_wm_base_pong (base, serial); }
static const struct xdg_wm_base_listener wm_listener = { ping };
static void configure (void *data, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure (s, serial); redraw (); configured = 1; printf ("configured %dx%d\n", width, height); }
static const struct xdg_surface_listener surface_listener = { configure };
static void top_configure (void *data, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *states) { if (w > 0 && h > 0) { width = w; height = h; } }
static void top_close (void *data, struct xdg_toplevel *t) { running = 0; }
static const struct xdg_toplevel_listener top_listener = { top_configure, top_close };

static void global (void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
  if (!strcmp (interface, "wl_compositor")) compositor = wl_registry_bind (registry, name, &wl_compositor_interface, 4);
  else if (!strcmp (interface, "wl_shm")) shm = wl_registry_bind (registry, name, &wl_shm_interface, 1);
  else if (!strcmp (interface, "wl_seat")) seat = wl_registry_bind (registry, name, &wl_seat_interface, version < 5 ? version : 5);
  else if (!strcmp (interface, "xdg_wm_base")) { wm = wl_registry_bind (registry, name, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener (wm, &wm_listener, NULL); }
}
static void global_remove (void *data, struct wl_registry *registry, uint32_t name) {}
static const struct wl_registry_listener registry_listener = { global, global_remove };

static void open_window (const char *title) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  display = wl_display_connect (NULL);
  if (!display) { fprintf (stderr, "no display\n"); exit (1); }
  struct wl_registry *registry = wl_display_get_registry (display);
  wl_registry_add_listener (registry, &registry_listener, NULL);
  wl_display_roundtrip (display);
  if (!compositor || !shm || !wm) { fprintf (stderr, "the display lacks a global\n"); exit (1); }
  surface = wl_compositor_create_surface (compositor);
  xsurface = xdg_wm_base_get_xdg_surface (wm, surface);
  xdg_surface_add_listener (xsurface, &surface_listener, NULL);
  toplevel = xdg_surface_get_toplevel (xsurface);
  xdg_toplevel_add_listener (toplevel, &top_listener, NULL);
  xdg_toplevel_set_title (toplevel, title);
  xdg_toplevel_set_maximized (toplevel);
  wl_surface_commit (surface);
}
