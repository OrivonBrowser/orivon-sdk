/* Shared by the surface probes: one connection with every global bound, shared-memory buffers, a toplevel. */
#define _GNU_SOURCE
#include <errno.h>
#include <poll.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include "xdg-shell-client-protocol.h"
#include "viewporter-client-protocol.h"
#include "presentation-time-client-protocol.h"
#include "fractional-scale-v1-client-protocol.h"
#include "single-pixel-buffer-v1-client-protocol.h"
#include "idle-inhibit-unstable-v1-client-protocol.h"
#include "xdg-output-unstable-v1-client-protocol.h"

static void check (const char *id, int good, const char *fmt, ...) __attribute__((format (printf, 3, 4)));
#include <stdarg.h>
static void check (const char *id, int good, const char *fmt, ...) {
  va_list a; va_start (a, fmt);
  printf ("%s %s", good ? "ok" : "not ok", id);
  if (!good) { printf (" "); vprintf (fmt, a); }
  printf ("\n"); va_end (a); fflush (stdout);
}

typedef struct {
  struct wl_display *d; struct wl_registry *reg;
  struct wl_compositor *comp; struct wl_subcompositor *sub; struct wl_shm *shm; struct wl_output *out; struct xdg_wm_base *wm;
  struct wp_viewporter *vp; struct wp_presentation *pres; struct wp_fractional_scale_manager_v1 *frac;
  struct wp_single_pixel_buffer_manager_v1 *single; struct zwp_idle_inhibit_manager_v1 *idle; struct zxdg_output_manager_v1 *xout;
  uint32_t formats[64]; int nformats; uint32_t clock;
  char globals[2048];
} Conn;

static void c_ping (void *d, struct xdg_wm_base *b, uint32_t s) { xdg_wm_base_pong (b, s); }
static const struct xdg_wm_base_listener c_wm = { c_ping };
static void c_format (void *d, struct wl_shm *s, uint32_t f) { Conn *c = d; if (c->nformats < 64) c->formats[c->nformats++] = f; }
static const struct wl_shm_listener c_shm = { c_format };
static void c_clock (void *d, struct wp_presentation *p, uint32_t id) { ((Conn *) d)->clock = id; }
static const struct wp_presentation_listener c_pres = { c_clock };

#define UPTO(v) (version < (v) ? version : (v))
static void c_global (void *data, struct wl_registry *r, uint32_t name, const char *i, uint32_t version) {
  Conn *c = data;
  snprintf (c->globals + strlen (c->globals), sizeof c->globals - strlen (c->globals), " %s:%u:%u", i, version, name);
  if (!strcmp (i, "wl_compositor")) c->comp = wl_registry_bind (r, name, &wl_compositor_interface, UPTO (6));
  else if (!strcmp (i, "wl_subcompositor")) c->sub = wl_registry_bind (r, name, &wl_subcompositor_interface, 1);
  else if (!strcmp (i, "wl_shm")) { c->shm = wl_registry_bind (r, name, &wl_shm_interface, 1); wl_shm_add_listener (c->shm, &c_shm, c); }
  else if (!strcmp (i, "wl_output") && !c->out) c->out = wl_registry_bind (r, name, &wl_output_interface, UPTO (4));
  else if (!strcmp (i, "xdg_wm_base")) { c->wm = wl_registry_bind (r, name, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener (c->wm, &c_wm, c); }
  else if (!strcmp (i, "wp_viewporter")) c->vp = wl_registry_bind (r, name, &wp_viewporter_interface, 1);
  else if (!strcmp (i, "wp_presentation")) { c->pres = wl_registry_bind (r, name, &wp_presentation_interface, 1); wp_presentation_add_listener (c->pres, &c_pres, c); }
  else if (!strcmp (i, "wp_fractional_scale_manager_v1")) c->frac = wl_registry_bind (r, name, &wp_fractional_scale_manager_v1_interface, 1);
  else if (!strcmp (i, "wp_single_pixel_buffer_manager_v1")) c->single = wl_registry_bind (r, name, &wp_single_pixel_buffer_manager_v1_interface, 1);
  else if (!strcmp (i, "zwp_idle_inhibit_manager_v1")) c->idle = wl_registry_bind (r, name, &zwp_idle_inhibit_manager_v1_interface, 1);
  else if (!strcmp (i, "zxdg_output_manager_v1")) c->xout = wl_registry_bind (r, name, &zxdg_output_manager_v1_interface, UPTO (3));
}
static void c_remove (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener c_registry = { c_global, c_remove };

static Conn *connect_display (void) {
  Conn *c = calloc (1, sizeof *c);
  c->d = wl_display_connect (NULL);
  if (!c->d) { printf ("not ok connect %s\n", strerror (errno)); exit (1); }
  c->reg = wl_display_get_registry (c->d);
  wl_registry_add_listener (c->reg, &c_registry, c);
  wl_display_roundtrip (c->d); wl_display_roundtrip (c->d);
  return c;
}

static long long now_ms (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec * 1000LL + t.tv_nsec / 1000000; }

/* Dispatches for up to `ms`, or until *flag is nonzero. */
static int wait_for (struct wl_display *d, int *flag, int ms) {
  long long end = now_ms () + ms;
  while (!(flag && *flag)) {
    while (wl_display_prepare_read (d) != 0) wl_display_dispatch_pending (d);
    wl_display_flush (d);
    struct pollfd p = { wl_display_get_fd (d), POLLIN, 0 };
    int left = (int) (end - now_ms ());
    if (left <= 0 || poll (&p, 1, left) <= 0) { wl_display_cancel_read (d); if (left <= 0) break; continue; }
    if (wl_display_read_events (d) < 0) return -1;
    if (wl_display_dispatch_pending (d) < 0) return -1;
  }
  return flag ? *flag : 0;
}

typedef struct { struct wl_buffer *b; uint32_t *px; int w, h, released; struct wl_shm_pool *pool; int fd; size_t size; } Buf;
static void b_release (void *d, struct wl_buffer *b) { ((Buf *) d)->released++; }
static const struct wl_buffer_listener b_listener = { b_release };

static Buf *buffer_of (Conn *c, int w, int h, uint32_t format, uint32_t colour) {
  Buf *b = calloc (1, sizeof *b); b->w = w; b->h = h; b->size = (size_t) w * h * 4;
  b->fd = memfd_create ("probe", MFD_CLOEXEC);
  if (b->fd < 0 || ftruncate (b->fd, b->size) < 0) { perror ("memfd"); exit (1); }
  b->px = mmap (NULL, b->size, PROT_READ | PROT_WRITE, MAP_SHARED, b->fd, 0);
  if (b->px == MAP_FAILED) { perror ("mmap"); exit (1); }
  for (int i = 0; i < w * h; i++) b->px[i] = colour;
  b->pool = wl_shm_create_pool (c->shm, b->fd, b->size);
  b->b = wl_shm_pool_create_buffer (b->pool, 0, w, h, w * 4, format);
  wl_buffer_add_listener (b->b, &b_listener, b);
  return b;
}

typedef struct { struct wl_surface *s; struct xdg_surface *x; struct xdg_toplevel *t; int w, h, configured, entered, left, pscale, ptransform; } Win;
static void s_enter (void *d, struct wl_surface *s, struct wl_output *o) { ((Win *) d)->entered++; }
static void s_leave (void *d, struct wl_surface *s, struct wl_output *o) { ((Win *) d)->left++; }
static void s_scale (void *d, struct wl_surface *s, int32_t f) { ((Win *) d)->pscale = f; }
static void s_transform (void *d, struct wl_surface *s, uint32_t f) { ((Win *) d)->ptransform = f + 1; }
static const struct wl_surface_listener s_listener = { s_enter, s_leave, s_scale, s_transform };
static void x_configure (void *d, struct xdg_surface *x, uint32_t serial) { xdg_surface_ack_configure (x, serial); ((Win *) d)->configured = 1; }
static const struct xdg_surface_listener x_listener = { x_configure };
static void t_configure (void *d, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *st) { if (w > 0 && h > 0) { ((Win *) d)->w = w; ((Win *) d)->h = h; } }
static void t_close (void *d, struct xdg_toplevel *t) {}
static const struct xdg_toplevel_listener t_listener = { t_configure, t_close };

/* A toplevel configured and not yet given a buffer. */
static Win *window_of (Conn *c, int fullscreen) {
  Win *w = calloc (1, sizeof *w); w->w = 200; w->h = 150;
  w->s = wl_compositor_create_surface (c->comp);
  wl_surface_add_listener (w->s, &s_listener, w);
  w->x = xdg_wm_base_get_xdg_surface (c->wm, w->s); xdg_surface_add_listener (w->x, &x_listener, w);
  w->t = xdg_surface_get_toplevel (w->x); xdg_toplevel_add_listener (w->t, &t_listener, w);
  if (fullscreen) xdg_toplevel_set_fullscreen (w->t, NULL);
  wl_surface_commit (w->s);
  wait_for (c->d, &w->configured, 3000);
  return w;
}
static void put (struct wl_surface *s, Buf *b) {
  wl_surface_attach (s, b->b, 0, 0);
  wl_surface_damage (s, 0, 0, INT32_MAX, INT32_MAX);
  wl_surface_commit (s);
}
typedef struct { int done; uint32_t time; int order; } Frame;
static int frame_count;
static void f_done (void *d, struct wl_callback *cb, uint32_t t) { Frame *f = d; f->done++; f->time = t; f->order = ++frame_count; wl_callback_destroy (cb); }
static const struct wl_callback_listener f_listener = { f_done };
static Frame *frame_on (struct wl_surface *s) { Frame *f = calloc (1, sizeof *f); wl_callback_add_listener (wl_surface_frame (s), &f_listener, f); return f; }
