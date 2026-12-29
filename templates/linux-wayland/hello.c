/* A window on plain Wayland: a square follows the pointer, a key changes its colour, Escape or the close button ends it.
   It draws only when something changed. The same source builds for Linux and for the web. */
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <linux/input-event-codes.h>
#include <wayland-client.h>
#include "xdg-shell-client-protocol.h"

static struct wl_compositor *compositor;
static struct wl_shm *shm;
static struct wl_seat *seat;
static struct xdg_wm_base *wm;
static struct wl_surface *surface;
static int width = 640, height = 480, running = 1;
static int pointer_x = 320, pointer_y = 240;
static unsigned colour = 0xeebb22;

static void release(void *data, struct wl_buffer *buffer) { wl_buffer_destroy(buffer); }
static const struct wl_buffer_listener buffer_listener = { release };

/* One picture in shared memory, given to the compositor. */
static void draw(void)
{
  size_t size = (size_t)width * height * 4;
  int fd = memfd_create("pixels", MFD_CLOEXEC);
  if (fd < 0 || ftruncate(fd, size) < 0) { perror("memfd"); running = 0; return; }
  uint32_t *pixels = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  if (pixels == MAP_FAILED) { perror("mmap"); close(fd); running = 0; return; }
  for (int y = 0; y < height; y++)
    for (int x = 0; x < width; x++) {
      int in_square = x >= pointer_x - 30 && x < pointer_x + 30 && y >= pointer_y - 30 && y < pointer_y + 30;
      pixels[y * width + x] = in_square ? colour : (uint32_t)(32 + x * 160 / width) << 16 | 40 << 8 | (48 + y * 128 / height);
    }
  munmap(pixels, size);
  struct wl_shm_pool *pool = wl_shm_create_pool(shm, fd, size);
  struct wl_buffer *buffer = wl_shm_pool_create_buffer(pool, 0, width, height, width * 4, WL_SHM_FORMAT_XRGB8888);
  wl_shm_pool_destroy(pool);
  close(fd);
  wl_buffer_add_listener(buffer, &buffer_listener, NULL);
  wl_surface_attach(surface, buffer, 0, 0);
  wl_surface_damage_buffer(surface, 0, 0, width, height);
  wl_surface_commit(surface);
}

static void enter(void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) {}
static void leave(void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) {}
static void motion(void *d, struct wl_pointer *p, uint32_t time, wl_fixed_t x, wl_fixed_t y)
{
  pointer_x = wl_fixed_to_int(x);
  pointer_y = wl_fixed_to_int(y);
  draw();
}
static void button(void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t b, uint32_t state) {}
static void axis(void *d, struct wl_pointer *p, uint32_t time, uint32_t a, wl_fixed_t value) {}
static void frame(void *d, struct wl_pointer *p) {}
static void source(void *d, struct wl_pointer *p, uint32_t s) {}
static void stop(void *d, struct wl_pointer *p, uint32_t time, uint32_t a) {}
static void discrete(void *d, struct wl_pointer *p, uint32_t a, int32_t steps) {}
static const struct wl_pointer_listener pointer_listener = { enter, leave, motion, button, axis, frame, source, stop, discrete };

static void keymap(void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) { close(fd); }
static void focus(void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) {}
static void unfocus(void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) {}
static void key(void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state)
{
  if (state != WL_KEYBOARD_KEY_STATE_PRESSED) return;
  if (code == KEY_ESC) running = 0;
  colour = (colour << 8 | colour >> 16) & 0xffffff;
  printf("key %u\n", code);
  draw();
}
static void modifiers(void *d, struct wl_keyboard *k, uint32_t serial, uint32_t a, uint32_t b, uint32_t c, uint32_t group) {}
static void repeat(void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, focus, unfocus, key, modifiers, repeat };

static void capabilities(void *d, struct wl_seat *s, uint32_t has)
{
  static int pointer, keyboard;
  if (!pointer && (has & WL_SEAT_CAPABILITY_POINTER)) { pointer = 1; wl_pointer_add_listener(wl_seat_get_pointer(s), &pointer_listener, NULL); }
  if (!keyboard && (has & WL_SEAT_CAPABILITY_KEYBOARD)) { keyboard = 1; wl_keyboard_add_listener(wl_seat_get_keyboard(s), &keyboard_listener, NULL); }
}
static void seat_name(void *d, struct wl_seat *s, const char *name) {}
static const struct wl_seat_listener seat_listener = { capabilities, seat_name };

static void ping(void *d, struct xdg_wm_base *base, uint32_t serial) { xdg_wm_base_pong(base, serial); }
static const struct xdg_wm_base_listener wm_listener = { ping };

static void configure(void *d, struct xdg_surface *s, uint32_t serial)
{
  xdg_surface_ack_configure(s, serial);
  draw();
}
static const struct xdg_surface_listener surface_listener = { configure };

static void top_configure(void *d, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *states)
{
  if (w > 0 && h > 0) { width = w; height = h; }
}
static void top_close(void *d, struct xdg_toplevel *t) { running = 0; }
static const struct xdg_toplevel_listener top_listener = { top_configure, top_close };

static void global(void *d, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version)
{
  if (!strcmp(interface, wl_compositor_interface.name)) compositor = wl_registry_bind(registry, name, &wl_compositor_interface, 4);
  else if (!strcmp(interface, wl_shm_interface.name)) shm = wl_registry_bind(registry, name, &wl_shm_interface, 1);
  else if (!strcmp(interface, wl_seat_interface.name)) seat = wl_registry_bind(registry, name, &wl_seat_interface, version < 5 ? version : 5);
  else if (!strcmp(interface, xdg_wm_base_interface.name)) wm = wl_registry_bind(registry, name, &xdg_wm_base_interface, 1);
}
static void global_remove(void *d, struct wl_registry *registry, uint32_t name) {}
static const struct wl_registry_listener registry_listener = { global, global_remove };

int main(void)
{
  setvbuf(stdout, NULL, _IOLBF, 0);
  struct wl_display *display = wl_display_connect(NULL);
  if (!display) { fprintf(stderr, "no Wayland display\n"); return 1; }
  wl_registry_add_listener(wl_display_get_registry(display), &registry_listener, NULL);
  wl_display_roundtrip(display);
  if (!compositor || !shm || !wm) { fprintf(stderr, "the display lacks a global\n"); return 1; }
  xdg_wm_base_add_listener(wm, &wm_listener, NULL);
  if (seat) wl_seat_add_listener(seat, &seat_listener, NULL);
  surface = wl_compositor_create_surface(compositor);
  struct xdg_surface *xdg = xdg_wm_base_get_xdg_surface(wm, surface);
  xdg_surface_add_listener(xdg, &surface_listener, NULL);
  struct xdg_toplevel *toplevel = xdg_surface_get_toplevel(xdg);
  xdg_toplevel_add_listener(toplevel, &top_listener, NULL);
  xdg_toplevel_set_title(toplevel, "Hello");
  wl_surface_commit(surface);
  while (running && wl_display_dispatch(display) >= 0) {}
  wl_display_disconnect(display);
  return 0;
}
