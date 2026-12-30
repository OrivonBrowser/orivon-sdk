/* A connection to the display with a window of its own, a data device and a primary selection device, and the pipes of
   both ends pumped by hand: two of these in one program are, to the display, two programs. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include "primary-selection-client-protocol.h"
#include "xdg-shell-client-protocol.h"

#define MOST_TYPES 32
typedef struct Offer { void *proxy; int primary; int ntypes; char *types[MOST_TYPES]; uint32_t actions, action; } Offer;
typedef struct Conn {
  const char *name;
  struct wl_display *display; struct wl_compositor *compositor; struct wl_shm *shm; struct wl_seat *seat; struct xdg_wm_base *wm;
  struct wl_subcompositor *subcompositor;
  struct wl_data_device_manager *manager; struct wl_data_device *device;
  struct zwp_primary_selection_device_manager_v1 *pmanager; struct zwp_primary_selection_device_v1 *pdevice;
  struct wl_surface *surface; struct xdg_surface *xsurface; struct xdg_toplevel *toplevel;
  struct wl_keyboard *keyboard; struct wl_pointer *pointer;
  Offer *selection, *primary, *drag;
  int selections, primaries, focused, configured, width, height, manager_version, device_version;
  uint32_t serial, button_serial;
  struct wl_surface *under; double px, py;
} Conn;

/* What one source was asked to hand out, by type. */
typedef struct Payload { const char *type; const uint8_t *bytes; size_t size; int silent, slow; } Payload;
typedef struct Source { Conn *conn; void *proxy; int primary, cancelled, sent, dropped, finished; uint32_t action; const char *target; Payload *payloads; int npayloads; const char *name; } Source;

typedef struct Out { int fd; const uint8_t *bytes; size_t size, at; int slow; uint64_t next; } Out;
static Out outs[64];
static Conn *conns[8]; static int nconns;
static int verbose = 1;

static uint64_t now_ms (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return (uint64_t) t.tv_sec * 1000 + t.tv_nsec / 1000000; }
static void say (const char *fmt, ...) { va_list a; va_start (a, fmt); vprintf (fmt, a); va_end (a); putchar ('\n'); fflush (stdout); }
static void event (Conn *c, const char *fmt, ...) { if (!verbose) return; va_list a; printf ("ev %s ", c->name); va_start (a, fmt); vprintf (fmt, a); va_end (a); putchar ('\n'); fflush (stdout); }

static void flush_outs (void) {
  for (int i = 0; i < 64; i++) {
    Out *o = &outs[i];
    if (!o->fd || now_ms () < o->next) continue;
    size_t n = o->size - o->at; if (n > 65536) n = 65536; if (o->slow && n > 4096) n = 4096;
    ssize_t w = n ? write (o->fd, o->bytes + o->at, n) : 0;
    if (w < 0 && errno == EAGAIN) continue;
    if (w < 0) { say ("write failed: %s", strerror (errno)); close (o->fd); o->fd = 0; continue; }
    o->at += w; o->next = o->slow ? now_ms () + o->slow : 0;
    if (o->at >= o->size) { close (o->fd); o->fd = 0; }
  }
}

/* Runs every connection for up to ms, until done() says so. A pipe to read, when given, is read into *got. */
static int pump (int ms, int (*done) (void *), void *arg, int rfd, uint8_t **got, size_t *glen) {
  uint64_t end = now_ms () + ms; size_t cap = 0;
  for (;;) {
    for (int i = 0; i < nconns; i++) { wl_display_dispatch_pending (conns[i]->display); wl_display_flush (conns[i]->display); }
    if (done && done (arg)) return 1;
    if (now_ms () >= end) return 0;
    flush_outs ();
    struct pollfd p[80]; int n = 0;
    for (int i = 0; i < nconns; i++) p[n++] = (struct pollfd) { wl_display_get_fd (conns[i]->display), POLLIN, 0 };
    int busy = 0;
    for (int i = 0; i < 64; i++) if (outs[i].fd) { busy = 1; if (!outs[i].next) p[n++] = (struct pollfd) { outs[i].fd, POLLOUT, 0 }; }
    int ri = -1; if (rfd >= 0) { ri = n; p[n++] = (struct pollfd) { rfd, POLLIN, 0 }; }
    for (int i = 0; i < nconns; i++) while (wl_display_prepare_read (conns[i]->display) != 0) wl_display_dispatch_pending (conns[i]->display);
    int r = poll (p, n, busy ? 2 : 20);
    for (int i = 0; i < nconns; i++) { if (r > 0 && (p[i].revents & POLLIN)) wl_display_read_events (conns[i]->display); else wl_display_cancel_read (conns[i]->display); }
    if (ri >= 0 && (p[ri].revents & (POLLIN | POLLHUP | POLLERR))) {
      for (;;) {
        if (*glen + 65536 > cap) { cap = cap ? cap * 2 : 131072; *got = realloc (*got, cap); }
        ssize_t k = read (rfd, *got + *glen, 65536);
        if (k > 0) { *glen += k; continue; }
        if (k == 0) return 2;
        break;
      }
    }
  }
}
static void settle (int ms) { pump (ms, NULL, NULL, -1, NULL, NULL); }
static void sync_all (void) { for (int k = 0; k < 2; k++) for (int i = 0; i < nconns; i++) wl_display_roundtrip (conns[i]->display); settle (60); }

/* ---- offers ---- */
static void offer_type (void *d, struct wl_data_offer *o, const char *type) { Offer *x = d; if (x->ntypes < MOST_TYPES) x->types[x->ntypes++] = strdup (type); }
static void offer_actions (void *d, struct wl_data_offer *o, uint32_t a) { Offer *x = d; x->actions = a; }
static void offer_action (void *d, struct wl_data_offer *o, uint32_t a) { Offer *x = d; x->action = a; if (verbose) say ("ev offer action %u", a); }
static const struct wl_data_offer_listener offer_listener = { offer_type, offer_actions, offer_action };
static void poffer_type (void *d, struct zwp_primary_selection_offer_v1 *o, const char *type) { Offer *x = d; if (x->ntypes < MOST_TYPES) x->types[x->ntypes++] = strdup (type); }
static const struct zwp_primary_selection_offer_v1_listener poffer_listener = { poffer_type };

static void data_offer (void *d, struct wl_data_device *dd, struct wl_data_offer *o) {
  Offer *x = calloc (1, sizeof *x); x->proxy = o; wl_data_offer_add_listener (o, &offer_listener, x);
}
static Offer *of (struct wl_data_offer *o) { return o ? wl_data_offer_get_user_data (o) : NULL; }
static void dd_enter (void *d, struct wl_data_device *dd, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o);
static void dd_leave (void *d, struct wl_data_device *dd);
static void dd_motion (void *d, struct wl_data_device *dd, uint32_t time, wl_fixed_t x, wl_fixed_t y);
static void dd_drop (void *d, struct wl_data_device *dd);
static void selection (void *d, struct wl_data_device *dd, struct wl_data_offer *o) {
  Conn *c = d; c->selection = of (o); c->selections++; event (c, "selection %s", o ? "offer" : "none");
}
static const struct wl_data_device_listener device_listener = { data_offer, dd_enter, dd_leave, dd_motion, dd_drop, selection };
static void p_offer (void *d, struct zwp_primary_selection_device_v1 *dv, struct zwp_primary_selection_offer_v1 *o) {
  Offer *x = calloc (1, sizeof *x); x->proxy = o; x->primary = 1; zwp_primary_selection_offer_v1_add_listener (o, &poffer_listener, x);
}
static void p_selection (void *d, struct zwp_primary_selection_device_v1 *dv, struct zwp_primary_selection_offer_v1 *o) {
  Conn *c = d; c->primary = o ? zwp_primary_selection_offer_v1_get_user_data (o) : NULL; c->primaries++; event (c, "primary %s", o ? "offer" : "none");
}
static const struct zwp_primary_selection_device_v1_listener pdevice_listener = { p_offer, p_selection };

/* ---- sources ---- */
static void hand (Source *s, const char *type, int fd) {
  s->sent++;
  for (int i = 0; i < s->npayloads; i++) {
    Payload *p = &s->payloads[i];
    if (strcmp (p->type, type)) continue;
    if (p->silent) return;                 /* the pipe stays open and nothing is written */
    for (int k = 0; k < 64; k++) if (!outs[k].fd) {
      fcntl (fd, F_SETFL, fcntl (fd, F_GETFL) | O_NONBLOCK);
      outs[k] = (Out) { fd, p->bytes, p->size, 0, p->slow, 0 }; return;
    }
  }
  close (fd);
}
static void src_target (void *d, struct wl_data_source *p, const char *type) { Source *s = d; s->target = type ? strdup (type) : NULL; event (s->conn, "%s target %s", s->name, type ? type : "(null)"); }
static void src_send (void *d, struct wl_data_source *p, const char *type, int32_t fd) { Source *s = d; event (s->conn, "%s send %s", s->name, type); hand (s, type, fd); }
static void src_cancelled (void *d, struct wl_data_source *p) { Source *s = d; s->cancelled++; event (s->conn, "%s cancelled", s->name); }
static void src_dropped (void *d, struct wl_data_source *p) { Source *s = d; s->dropped++; event (s->conn, "%s dnd_drop_performed", s->name); }
static void src_finished (void *d, struct wl_data_source *p) { Source *s = d; s->finished++; event (s->conn, "%s dnd_finished", s->name); }
static void src_action (void *d, struct wl_data_source *p, uint32_t a) { Source *s = d; s->action = a; event (s->conn, "%s action %u", s->name, a); }
static const struct wl_data_source_listener source_listener = { src_target, src_send, src_cancelled, src_dropped, src_finished, src_action };
static void psrc_send (void *d, struct zwp_primary_selection_source_v1 *p, const char *type, int32_t fd) { Source *s = d; event (s->conn, "%s send %s", s->name, type); hand (s, type, fd); }
static void psrc_cancelled (void *d, struct zwp_primary_selection_source_v1 *p) { Source *s = d; s->cancelled++; event (s->conn, "%s cancelled", s->name); }
static const struct zwp_primary_selection_source_v1_listener psource_listener = { psrc_send, psrc_cancelled };

static Source *source (Conn *c, const char *name, Payload *payloads, int n) {
  Source *s = calloc (1, sizeof *s); s->conn = c; s->name = name; s->payloads = payloads; s->npayloads = n;
  s->proxy = wl_data_device_manager_create_data_source (c->manager);
  wl_data_source_add_listener (s->proxy, &source_listener, s);
  for (int i = 0; i < n; i++) wl_data_source_offer (s->proxy, payloads[i].type);
  return s;
}
static Source *psource (Conn *c, const char *name, Payload *payloads, int n) {
  Source *s = calloc (1, sizeof *s); s->conn = c; s->name = name; s->payloads = payloads; s->npayloads = n; s->primary = 1;
  s->proxy = zwp_primary_selection_device_manager_v1_create_source (c->pmanager);
  zwp_primary_selection_source_v1_add_listener (s->proxy, &psource_listener, s);
  for (int i = 0; i < n; i++) zwp_primary_selection_source_v1_offer (s->proxy, payloads[i].type);
  return s;
}

/* Reads an offer's type: 1 ended, 0 nothing came to an end in ms. */
static int take (Conn *c, Offer *o, const char *type, uint8_t **got, size_t *len, int ms) {
  int ends[2]; *got = NULL; *len = 0;
  if (!o || pipe2 (ends, O_CLOEXEC) != 0) return -1;
  fcntl (ends[0], F_SETFL, O_NONBLOCK);
  if (o->primary) zwp_primary_selection_offer_v1_receive (o->proxy, type, ends[1]); else wl_data_offer_receive (o->proxy, type, ends[1]);
  wl_display_flush (c->display); close (ends[1]);
  int r = pump (ms, NULL, NULL, ends[0], got, len);
  close (ends[0]);
  return r == 2;
}

/* ---- the window ---- */
struct mapping { void *pixels; size_t size; };
static void release (void *data, struct wl_buffer *buffer) { struct mapping *m = data; munmap (m->pixels, m->size); free (m); wl_buffer_destroy (buffer); }
static const struct wl_buffer_listener buffer_listener = { release };
static void paint (Conn *c, struct wl_surface *s, int w, int h, uint32_t colour) {
  size_t size = (size_t) w * h * 4; int fd = memfd_create ("px", MFD_CLOEXEC);
  if (fd < 0 || ftruncate (fd, size) < 0) { perror ("memfd"); exit (1); }
  uint32_t *px = mmap (NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  for (size_t i = 0; i < size / 4; i++) px[i] = colour;
  struct wl_shm_pool *pool = wl_shm_create_pool (c->shm, fd, size);
  struct wl_buffer *b = wl_shm_pool_create_buffer (pool, 0, w, h, w * 4, WL_SHM_FORMAT_XRGB8888);
  struct mapping *m = malloc (sizeof *m); *m = (struct mapping) { px, size }; wl_buffer_add_listener (b, &buffer_listener, m);
  wl_shm_pool_destroy (pool); close (fd);
  wl_surface_attach (s, b, 0, 0); wl_surface_damage_buffer (s, 0, 0, w, h); wl_surface_commit (s);
}
static uint32_t colour_of (Conn *c) { return c->name[0] == 'A' ? 0x336699 : c->name[0] == 'B' ? 0x993333 : 0x339933; }
static void redraw (Conn *c) { paint (c, c->surface, c->width, c->height, colour_of (c)); }
static void ping (void *d, struct xdg_wm_base *b, uint32_t s) { xdg_wm_base_pong (b, s); }
static const struct xdg_wm_base_listener wm_listener = { ping };
static void configure (void *d, struct xdg_surface *s, uint32_t serial) { Conn *c = d; xdg_surface_ack_configure (s, serial); redraw (c); c->configured = 1; }
static const struct xdg_surface_listener xsurface_listener = { configure };
static void top_configure (void *d, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *st) { Conn *c = d; if (w > 0 && h > 0) { c->width = w; c->height = h; } }
static void top_close (void *d, struct xdg_toplevel *t) { exit (0); }
static const struct xdg_toplevel_listener top_listener = { top_configure, top_close };

static void keymap (void *d, struct wl_keyboard *k, uint32_t f, int32_t fd, uint32_t size) { close (fd); }
static void kenter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) { Conn *c = d; c->focused = 1; c->serial = serial; event (c, "keyboard enter"); }
static void kleave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) { Conn *c = d; c->focused = 0; event (c, "keyboard leave"); }
static void on_key (Conn *c, uint32_t code);
static void key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state) { Conn *c = d; if (state) { c->serial = serial; on_key (c, code); } }
static void mods (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t a, uint32_t b, uint32_t cc, uint32_t g) {}
static void repeat (void *d, struct wl_keyboard *k, int32_t r, int32_t dl) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, kenter, kleave, key, mods, repeat };
static void on_button (Conn *c, uint32_t button, int down);
static void penter (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y) { Conn *c = d; c->under = s; c->px = wl_fixed_to_double (x); c->py = wl_fixed_to_double (y); event (c, "pointer enter"); }
static void pleave (void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) { Conn *c = d; c->under = NULL; event (c, "pointer leave"); }
static void pmotion (void *d, struct wl_pointer *p, uint32_t t, wl_fixed_t x, wl_fixed_t y) { Conn *c = d; c->px = wl_fixed_to_double (x); c->py = wl_fixed_to_double (y); }
static void pbutton (void *d, struct wl_pointer *p, uint32_t serial, uint32_t t, uint32_t button, uint32_t state) { Conn *c = d; c->button_serial = serial; c->serial = serial; on_button (c, button, state); }
static void paxis (void *d, struct wl_pointer *p, uint32_t t, uint32_t a, wl_fixed_t v) {}
static void pframe (void *d, struct wl_pointer *p) {}
static void pasrc (void *d, struct wl_pointer *p, uint32_t s) {}
static void pastop (void *d, struct wl_pointer *p, uint32_t t, uint32_t a) {}
static void padisc (void *d, struct wl_pointer *p, uint32_t a, int32_t v) {}
static const struct wl_pointer_listener pointer_listener = { penter, pleave, pmotion, pbutton, paxis, pframe, pasrc, pastop, padisc };

static void global (void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t version) {
  Conn *c = d;
  if (!strcmp (i, "wl_compositor")) c->compositor = wl_registry_bind (r, name, &wl_compositor_interface, 4);
  else if (!strcmp (i, "wl_subcompositor")) c->subcompositor = wl_registry_bind (r, name, &wl_subcompositor_interface, 1);
  else if (!strcmp (i, "wl_shm")) c->shm = wl_registry_bind (r, name, &wl_shm_interface, 1);
  else if (!strcmp (i, "wl_seat")) c->seat = wl_registry_bind (r, name, &wl_seat_interface, version < 5 ? version : 5);
  else if (!strcmp (i, "xdg_wm_base")) { c->wm = wl_registry_bind (r, name, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener (c->wm, &wm_listener, c); }
  else if (!strcmp (i, "wl_data_device_manager")) { int v = c->manager_version ? c->manager_version : 3; if ((int) version < v) v = version; c->manager = wl_registry_bind (r, name, &wl_data_device_manager_interface, v); c->device_version = v; }
  else if (!strcmp (i, "zwp_primary_selection_device_manager_v1")) c->pmanager = wl_registry_bind (r, name, &zwp_primary_selection_device_manager_v1_interface, 1);
}
static void global_remove (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener registry_listener = { global, global_remove };

/* A connection with no window yet; version: of the data device manager to bind (0 for 3). */
static Conn *connect_as (const char *name, int version) {
  Conn *c = calloc (1, sizeof *c); c->name = name; c->manager_version = version; c->width = 400; c->height = 300;
  c->display = wl_display_connect (NULL);
  if (!c->display) { say ("no display"); exit (1); }
  struct wl_registry *r = wl_display_get_registry (c->display);
  wl_registry_add_listener (r, &registry_listener, c);
  wl_display_roundtrip (c->display);
  conns[nconns++] = c;
  if (c->manager && c->seat) { c->device = wl_data_device_manager_get_data_device (c->manager, c->seat); wl_data_device_add_listener (c->device, &device_listener, c); }
  if (c->pmanager && c->seat) { c->pdevice = zwp_primary_selection_device_manager_v1_get_device (c->pmanager, c->seat); zwp_primary_selection_device_v1_add_listener (c->pdevice, &pdevice_listener, c); }
  return c;
}
static void window (Conn *c, int maximized) {
  c->keyboard = wl_seat_get_keyboard (c->seat); wl_keyboard_add_listener (c->keyboard, &keyboard_listener, c);
  c->pointer = wl_seat_get_pointer (c->seat); wl_pointer_add_listener (c->pointer, &pointer_listener, c);
  c->surface = wl_compositor_create_surface (c->compositor);
  c->xsurface = xdg_wm_base_get_xdg_surface (c->wm, c->surface); xdg_surface_add_listener (c->xsurface, &xsurface_listener, c);
  c->toplevel = xdg_surface_get_toplevel (c->xsurface); xdg_toplevel_add_listener (c->toplevel, &top_listener, c);
  xdg_toplevel_set_title (c->toplevel, c->name);
  if (maximized) xdg_toplevel_set_maximized (c->toplevel);
  wl_surface_commit (c->surface);
}
static void destroy_window (Conn *c) { xdg_toplevel_destroy (c->toplevel); xdg_surface_destroy (c->xsurface); wl_surface_destroy (c->surface); c->surface = NULL; }
static int focused_done (void *p) { return ((Conn *) p)->focused; }
static int wait_focus (Conn *c) { return pump (5000, focused_done, c, -1, NULL, NULL); }

static void check (int ok, const char *id, const char *fmt, ...) {
  if (ok) { say ("ok %s", id); return; }
  printf ("not ok %s ", id); va_list a; va_start (a, fmt); vprintf (fmt, a); va_end (a); putchar ('\n'); fflush (stdout);
}
static uint8_t *pattern (size_t n) { uint8_t *p = malloc (n ? n : 1); for (size_t i = 0; i < n; i++) p[i] = (uint8_t) (i * 31 + (i >> 8)); return p; }
