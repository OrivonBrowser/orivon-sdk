/* One connection per case: a protocol error ends a connection, so every case starts clean. */
#define _GNU_SOURCE
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <wayland-client.h>
#include "xdg-shell-client-protocol.h"
#include "xdg-decoration-client-protocol.h"
#include "xdg-activation-client-protocol.h"
#include "xdg-foreign-client-protocol.h"
#include "server-decoration-client-protocol.h"

typedef struct Win Win;
typedef struct {
  struct wl_display *display; struct wl_compositor *compositor; struct wl_shm *shm; struct wl_seat *seat; struct wl_subcompositor *sub;
  struct xdg_wm_base *wm; struct zxdg_decoration_manager_v1 *deco; struct xdg_activation_v1 *activation;
  struct zxdg_exporter_v2 *exporter; struct zxdg_importer_v2 *importer; struct org_kde_kwin_server_decoration_manager *kde;
  uint32_t kde_default; int pings; uint32_t wm_version; int pong;
} Conn;

struct Win {
  Conn *c; struct wl_surface *s; struct xdg_surface *x; struct xdg_toplevel *t; struct xdg_popup *p;
  uint32_t serial; int configures, toplevel_configures, closes, done, repositioned; uint32_t token;
  int w, h, px, py, pw, ph, bounds_w, bounds_h; uint32_t states, caps; int ack;
};

static int failures;
static void ok (const char *id) { printf ("ok %s\n", id); }
static void nok (const char *id, const char *fmt, int a, int b) { failures++; printf ("not ok %s ", id); printf (fmt, a, b); printf ("\n"); }
#define CHECK(id, cond, fmt, a, b) do { if (cond) ok (id); else nok (id, fmt, a, b); } while (0)

static void on_ping (void *d, struct xdg_wm_base *b, uint32_t serial) { Conn *c = d; c->pings++; if (c->pong) xdg_wm_base_pong (b, serial); }
static const struct xdg_wm_base_listener wm_l = { on_ping };
static void on_default_mode (void *d, struct org_kde_kwin_server_decoration_manager *m, uint32_t mode) { ((Conn *) d)->kde_default = mode; }
static const struct org_kde_kwin_server_decoration_manager_listener kde_l = { on_default_mode };

static void on_global (void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t v) {
  Conn *c = d;
#define B(field, iface, max) if (!strcmp (i, #iface)) c->field = wl_registry_bind (r, name, &iface##_interface, v < max ? v : max)
  B (compositor, wl_compositor, 4); B (shm, wl_shm, 1); B (seat, wl_seat, 5); B (sub, wl_subcompositor, 1); B (deco, zxdg_decoration_manager_v1, 1);
  B (activation, xdg_activation_v1, 1); B (exporter, zxdg_exporter_v2, 1); B (importer, zxdg_importer_v2, 1);
  if (!strcmp (i, "xdg_wm_base")) { c->wm_version = v < 6 ? v : 6; c->wm = wl_registry_bind (r, name, &xdg_wm_base_interface, c->wm_version); xdg_wm_base_add_listener (c->wm, &wm_l, c); }
  if (!strcmp (i, "org_kde_kwin_server_decoration_manager")) { c->kde = wl_registry_bind (r, name, &org_kde_kwin_server_decoration_manager_interface, 1); org_kde_kwin_server_decoration_manager_add_listener (c->kde, &kde_l, c); }
}
static void on_global_remove (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener reg_l = { on_global, on_global_remove };

static Conn *open_conn (void) {
  Conn *c = calloc (1, sizeof *c); c->pong = 1;
  c->display = wl_display_connect (NULL);
  if (!c->display) { fprintf (stderr, "no display\n"); exit (2); }
  wl_registry_add_listener (wl_display_get_registry (c->display), &reg_l, c);
  wl_display_roundtrip (c->display); wl_display_roundtrip (c->display);
  return c;
}
static void close_conn (Conn *c) { wl_display_disconnect (c->display); free (c); }
static int rt (Conn *c) { return wl_display_roundtrip (c->display); }
static void settle (Conn *c) { rt (c); rt (c); }

/* The error the connection ended with: its code, and the interface's name; -1 where it lives. */
static int error_of (Conn *c, const char **iface) {
  settle (c);
  if (wl_display_get_error (c->display) != EPROTO) return -1;
  const struct wl_interface *i = NULL; uint32_t id;
  int code = wl_display_get_protocol_error (c->display, &i, &id);
  if (iface) *iface = i ? i->name : "?";
  return code;
}
static void expect_error (const char *claim, Conn *c, const char *iface, int code) {
  const char *got = "-"; int e = error_of (c, &got);
  if (e == code && !strcmp (got, iface)) ok (claim);
  else { failures++; printf ("not ok %s wanted %s error %d, saw %s %d\n", claim, iface, code, got, e); }
  close_conn (c);
}
static void expect_alive (const char *claim, Conn *c) {
  const char *got = "-"; int e = error_of (c, &got);
  if (e == -1) ok (claim); else { failures++; printf ("not ok %s wanted no error, saw %s %d\n", claim, got, e); }
  close_conn (c);
}

static void buffer_release (void *d, struct wl_buffer *b) { wl_buffer_destroy (b); }
static const struct wl_buffer_listener buffer_l = { buffer_release };
static struct wl_buffer *buffer_of (Conn *c, int w, int h, uint32_t colour) {
  size_t size = (size_t) w * h * 4; int fd = memfd_create ("p", MFD_CLOEXEC);
  if (fd < 0 || ftruncate (fd, size) < 0) exit (2);
  uint32_t *p = mmap (NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  for (size_t i = 0; i < size / 4; i++) p[i] = colour;
  struct wl_shm_pool *pool = wl_shm_create_pool (c->shm, fd, size);
  struct wl_buffer *b = wl_shm_pool_create_buffer (pool, 0, w, h, w * 4, WL_SHM_FORMAT_XRGB8888);
  wl_buffer_add_listener (b, &buffer_l, NULL); wl_shm_pool_destroy (pool); close (fd); munmap (p, size);
  return b;
}
static void attach (Win *w, int width, int height, uint32_t colour) {
  wl_surface_attach (w->s, buffer_of (w->c, width, height, colour), 0, 0); wl_surface_damage (w->s, 0, 0, width, height); wl_surface_commit (w->s);
}

static void on_surface_configure (void *d, struct xdg_surface *s, uint32_t serial) { Win *w = d; w->serial = serial; w->configures++; if (w->ack) xdg_surface_ack_configure (s, serial); }
static const struct xdg_surface_listener surface_l = { on_surface_configure };
static void on_top_configure (void *d, struct xdg_toplevel *t, int32_t width, int32_t height, struct wl_array *states) {
  Win *w = d; w->toplevel_configures++; w->w = width; w->h = height; w->states = 0;
  uint32_t *s; wl_array_for_each (s, states) w->states |= 1u << *s;
}
static void on_close (void *d, struct xdg_toplevel *t) { ((Win *) d)->closes++; }
static void on_bounds (void *d, struct xdg_toplevel *t, int32_t width, int32_t height) { Win *w = d; w->bounds_w = width; w->bounds_h = height; }
static void on_caps (void *d, struct xdg_toplevel *t, struct wl_array *caps) { Win *w = d; w->caps = 0; uint32_t *s; wl_array_for_each (s, caps) w->caps |= 1u << *s; }
static const struct xdg_toplevel_listener top_l = { on_top_configure, on_close, on_bounds, on_caps };
static void on_popup_configure (void *d, struct xdg_popup *p, int32_t x, int32_t y, int32_t width, int32_t height) { Win *w = d; w->px = x; w->py = y; w->pw = width; w->ph = height; }
static void on_popup_done (void *d, struct xdg_popup *p) { ((Win *) d)->done++; }
static void on_repositioned (void *d, struct xdg_popup *p, uint32_t token) { Win *w = d; w->repositioned++; w->token = token; }
static const struct xdg_popup_listener popup_l = { on_popup_configure, on_popup_done, on_repositioned };

static Win *surface_only (Conn *c) {
  Win *w = calloc (1, sizeof *w); w->c = c; w->ack = 1; w->s = wl_compositor_create_surface (c->compositor);
  w->x = xdg_wm_base_get_xdg_surface (c->wm, w->s); xdg_surface_add_listener (w->x, &surface_l, w);
  return w;
}
static void as_toplevel (Win *w) { w->t = xdg_surface_get_toplevel (w->x); xdg_toplevel_add_listener (w->t, &top_l, w); }
static Win *toplevel (Conn *c) { Win *w = surface_only (c); as_toplevel (w); return w; }
/* A toplevel configured and, unless width is 0, shown. */
static Win *window (Conn *c, int width, int height) {
  Win *w = toplevel (c); wl_surface_commit (w->s); settle (c);
  if (width > 0) { attach (w, width, height, 0x336699); settle (c); }
  return w;
}
static struct xdg_positioner *positioner (Conn *c, int w, int h, int ax, int ay, int aw, int ah) {
  struct xdg_positioner *p = xdg_wm_base_create_positioner (c->wm);
  xdg_positioner_set_size (p, w, h); xdg_positioner_set_anchor_rect (p, ax, ay, aw, ah);
  return p;
}
static Win *popup_of (Conn *c, Win *parent, struct xdg_positioner *p) {
  Win *w = surface_only (c); w->p = xdg_surface_get_popup (w->x, parent->x, p); xdg_popup_add_listener (w->p, &popup_l, w);
  return w;
}
static void destroy_popup (Win *w) { xdg_popup_destroy (w->p); xdg_surface_destroy (w->x); wl_surface_destroy (w->s); free (w); }
static void destroy_window (Win *w) { xdg_toplevel_destroy (w->t); xdg_surface_destroy (w->x); wl_surface_destroy (w->s); free (w); }
