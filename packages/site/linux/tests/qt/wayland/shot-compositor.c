/* shot-compositor <picture.ppm> <program> [args]: a compositor just large enough to show one Wayland program and keep
 * what it drew. Built for Linux and for the host from this file, so the two pictures compare. It starts the program,
 * gives every toplevel a configure of its own choice (0x0), writes each committed wl_shm buffer of the newest toplevel
 * to the picture, and ends the program once nothing has been committed for a while. */
#define _GNU_SOURCE
#include <signal.h>
#include <spawn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include <wayland-server.h>
#include "xdg-shell-server-protocol.h"

extern char **environ;
#define QUIET_MS 3000
#define LIMIT_MS 90000

struct surface {
  struct wl_resource *resource, *xdg, *toplevel, *buffer, *frame;
  int configured;
};

static struct wl_display *display;
static struct wl_event_source *quiet;
static const char *picture;
static int pictures;

static void destroy(struct wl_client *c, struct wl_resource *r) { wl_resource_destroy(r); }

static void save(struct wl_resource *buffer) {
  struct wl_shm_buffer *shm = wl_shm_buffer_get(buffer);
  if (!shm) return;
  int width = wl_shm_buffer_get_width(shm), height = wl_shm_buffer_get_height(shm), stride = wl_shm_buffer_get_stride(shm);
  FILE *out = fopen(picture, "wb");
  if (!out) return;
  fprintf(out, "P6\n%d %d\n255\n", width, height);
  wl_shm_buffer_begin_access(shm);
  const uint8_t *data = wl_shm_buffer_get_data(shm);
  for (int y = 0; y < height; y++)
    for (int x = 0; x < width; x++) {
      const uint8_t *p = data + y * stride + x * 4; /* ARGB8888 and XRGB8888, little endian */
      uint8_t rgb[3] = { p[2], p[1], p[0] };
      fwrite(rgb, 1, 3, out);
    }
  wl_shm_buffer_end_access(shm);
  fclose(out);
  pictures++;
  printf("commit %dx%d format %u\n", width, height, wl_shm_buffer_get_format(shm));
  fflush(stdout);
}

static uint32_t now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

static void surface_attach(struct wl_client *c, struct wl_resource *r, struct wl_resource *buffer, int32_t x, int32_t y) {
  struct surface *s = wl_resource_get_user_data(r);
  s->buffer = buffer;
}

static void surface_frame(struct wl_client *c, struct wl_resource *r, uint32_t id) {
  struct surface *s = wl_resource_get_user_data(r);
  s->frame = wl_resource_create(c, &wl_callback_interface, 1, id);
}

static void surface_commit(struct wl_client *c, struct wl_resource *r) {
  struct surface *s = wl_resource_get_user_data(r);
  if (s->toplevel && !s->configured) {
    struct wl_array states;
    wl_array_init(&states);
    *(uint32_t *)wl_array_add(&states, sizeof(uint32_t)) = XDG_TOPLEVEL_STATE_ACTIVATED;
    xdg_toplevel_send_configure(s->toplevel, 0, 0, &states);
    wl_array_release(&states);
    xdg_surface_send_configure(s->xdg, wl_display_next_serial(display));
    s->configured = 1;
  }
  if (s->buffer) {
    if (s->toplevel) save(s->buffer);
    wl_buffer_send_release(s->buffer);
    s->buffer = NULL;
    wl_event_source_timer_update(quiet, QUIET_MS);
  }
  if (s->frame) {
    wl_callback_send_done(s->frame, now());
    wl_resource_destroy(s->frame);
    s->frame = NULL;
  }
}

static void surface_region(struct wl_client *c, struct wl_resource *r, struct wl_resource *region) {}
static void surface_damage(struct wl_client *c, struct wl_resource *r, int32_t x, int32_t y, int32_t w, int32_t h) {}
static void surface_int(struct wl_client *c, struct wl_resource *r, int32_t v) {}
static void surface_offset(struct wl_client *c, struct wl_resource *r, int32_t x, int32_t y) {}

static const struct wl_surface_interface surface_requests = {
  destroy, surface_attach, surface_damage, surface_frame, surface_region, surface_region, surface_commit, surface_int,
  surface_int, surface_damage, surface_offset,
};

static void surface_gone(struct wl_resource *r) { free(wl_resource_get_user_data(r)); }

static void region_change(struct wl_client *c, struct wl_resource *r, int32_t x, int32_t y, int32_t w, int32_t h) {}
static const struct wl_region_interface region_requests = { destroy, region_change, region_change };

static void create_surface(struct wl_client *c, struct wl_resource *r, uint32_t id) {
  struct surface *s = calloc(1, sizeof *s);
  s->resource = wl_resource_create(c, &wl_surface_interface, wl_resource_get_version(r), id);
  wl_resource_set_implementation(s->resource, &surface_requests, s, surface_gone);
}

static void create_region(struct wl_client *c, struct wl_resource *r, uint32_t id) {
  wl_resource_set_implementation(wl_resource_create(c, &wl_region_interface, 1, id), &region_requests, NULL, NULL);
}

static const struct wl_compositor_interface compositor_requests = { create_surface, create_region };

static void positioner_int2(struct wl_client *c, struct wl_resource *r, int32_t a, int32_t b) {}
static void positioner_rect(struct wl_client *c, struct wl_resource *r, int32_t a, int32_t b, int32_t d, int32_t e) {}
static void positioner_uint(struct wl_client *c, struct wl_resource *r, uint32_t a) {}
static void positioner_none(struct wl_client *c, struct wl_resource *r) {}
static const struct xdg_positioner_interface positioner_requests = {
  destroy, positioner_int2, positioner_rect, positioner_uint, positioner_uint, positioner_uint, positioner_int2,
  positioner_none, positioner_int2, positioner_uint,
};

static void top_parent(struct wl_client *c, struct wl_resource *r, struct wl_resource *parent) {}
static void top_string(struct wl_client *c, struct wl_resource *r, const char *s) {}
static void top_menu(struct wl_client *c, struct wl_resource *r, struct wl_resource *seat, uint32_t serial, int32_t x, int32_t y) {}
static void top_move(struct wl_client *c, struct wl_resource *r, struct wl_resource *seat, uint32_t serial) {}
static void top_resize(struct wl_client *c, struct wl_resource *r, struct wl_resource *seat, uint32_t serial, uint32_t edges) {}
static void top_size(struct wl_client *c, struct wl_resource *r, int32_t w, int32_t h) {}
static void top_none(struct wl_client *c, struct wl_resource *r) {}
static void top_output(struct wl_client *c, struct wl_resource *r, struct wl_resource *output) {}
static const struct xdg_toplevel_interface toplevel_requests = {
  destroy, top_parent, top_string, top_string, top_menu, top_move, top_resize, top_size, top_size, top_none, top_none,
  top_output, top_none, top_none,
};

static void get_toplevel(struct wl_client *c, struct wl_resource *r, uint32_t id) {
  struct surface *s = wl_resource_get_user_data(r);
  s->toplevel = wl_resource_create(c, &xdg_toplevel_interface, wl_resource_get_version(r), id);
  wl_resource_set_implementation(s->toplevel, &toplevel_requests, s, NULL);
}

/* Popups are accepted and never configured: the pictures are of toplevels. */
static void get_popup(struct wl_client *c, struct wl_resource *r, uint32_t id, struct wl_resource *parent, struct wl_resource *positioner) {
  wl_resource_create(c, &xdg_popup_interface, wl_resource_get_version(r), id);
}
static void geometry(struct wl_client *c, struct wl_resource *r, int32_t x, int32_t y, int32_t w, int32_t h) {}
static void ack(struct wl_client *c, struct wl_resource *r, uint32_t serial) {}
static const struct xdg_surface_interface xdg_surface_requests = { destroy, get_toplevel, get_popup, geometry, ack };

static void create_positioner(struct wl_client *c, struct wl_resource *r, uint32_t id) {
  wl_resource_set_implementation(wl_resource_create(c, &xdg_positioner_interface, wl_resource_get_version(r), id), &positioner_requests, NULL, NULL);
}
static void get_xdg_surface(struct wl_client *c, struct wl_resource *r, uint32_t id, struct wl_resource *surface) {
  struct surface *s = wl_resource_get_user_data(surface);
  s->xdg = wl_resource_create(c, &xdg_surface_interface, wl_resource_get_version(r), id);
  wl_resource_set_implementation(s->xdg, &xdg_surface_requests, s, NULL);
}
static void pong(struct wl_client *c, struct wl_resource *r, uint32_t serial) {}
static const struct xdg_wm_base_interface wm_requests = { destroy, create_positioner, get_xdg_surface, pong };

static void bind_compositor(struct wl_client *c, void *data, uint32_t version, uint32_t id) {
  wl_resource_set_implementation(wl_resource_create(c, &wl_compositor_interface, version, id), &compositor_requests, NULL, NULL);
}
static void bind_wm(struct wl_client *c, void *data, uint32_t version, uint32_t id) {
  wl_resource_set_implementation(wl_resource_create(c, &xdg_wm_base_interface, version, id), &wm_requests, NULL, NULL);
}
static void bind_output(struct wl_client *c, void *data, uint32_t version, uint32_t id) {
  struct wl_resource *r = wl_resource_create(c, &wl_output_interface, version, id);
  wl_output_send_geometry(r, 0, 0, 340, 190, 0, "orivon", "shot", 0);
  wl_output_send_mode(r, WL_OUTPUT_MODE_CURRENT, 1280, 720, 60000);
  if (version >= 2) { wl_output_send_scale(r, 1); wl_output_send_done(r); }
}

static int finished(void *data) {
  wl_display_terminate(display);
  return 0;
}

int main(int argc, char **argv) {
  if (argc < 3) return 64;
  picture = argv[1];
  display = wl_display_create();
  const char *socket = wl_display_add_socket_auto(display);
  if (!socket) { perror("socket"); return 1; }
  setenv("WAYLAND_DISPLAY", socket, 1);
  wl_display_init_shm(display);
  wl_global_create(display, &wl_compositor_interface, 4, NULL, bind_compositor);
  wl_global_create(display, &xdg_wm_base_interface, 1, NULL, bind_wm);
  wl_global_create(display, &wl_output_interface, 2, NULL, bind_output);
  struct wl_event_loop *loop = wl_display_get_event_loop(display);
  quiet = wl_event_loop_add_timer(loop, finished, NULL);
  struct wl_event_source *limit = wl_event_loop_add_timer(loop, finished, NULL);
  wl_event_source_timer_update(limit, LIMIT_MS);
  pid_t child;
  int error = posix_spawnp(&child, argv[2], NULL, NULL, argv + 2, environ);
  if (error) { fprintf(stderr, "cannot start %s: %d\n", argv[2], error); return 1; }
  wl_display_run(display);
  kill(child, SIGKILL);
  waitpid(child, NULL, 0);
  wl_display_destroy_clients(display);
  wl_display_destroy(display);
  printf("pictures %d\n", pictures);
  return pictures ? 0 : 1;
}
