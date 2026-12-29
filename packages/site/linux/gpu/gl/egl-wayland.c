/* A window surface on Wayland: the frame the Worker kept is named by a buffer of orivon_frames_v1. */
#include <errno.h>
#include <poll.h>
#include <stdlib.h>
#include <string.h>
#include <wayland-client.h>
#include <wayland-egl-backend.h>
#include "egl.h"
#include "orivon-frames-v1-client.h"

uint32_t orivon_egl_next_frame (void);

struct orivon_wayland {
  struct wl_display *display;
  struct wl_event_queue *queue;
  struct orivon_frames_v1 *frames;
  struct wl_list shown; /* struct shown: the frames the display has not given back */
};
struct shown { struct wl_list link; struct wl_buffer *buffer; };

static void global (void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
  (void) version;
  struct orivon_wayland *w = data;
  if (!strcmp (interface, "orivon_frames_v1")) w->frames = wl_registry_bind (registry, name, &orivon_frames_v1_interface, 1);
}
static void global_remove (void *data, struct wl_registry *registry, uint32_t name) { (void) data, (void) registry, (void) name; }
static const struct wl_registry_listener registry_listener = { global, global_remove };

int orivon_wayland_open (struct orivon_display *d) {
  if (d->wayland) return 0;
  struct orivon_wayland *w = calloc (1, sizeof *w);
  if (!w) return -1;
  wl_list_init (&w->shown);
  if (!d->wl) d->wl = wl_display_connect (NULL), d->owns_wl = 1;
  if (!d->wl) goto fail;
  w->display = d->wl;
  w->queue = wl_display_create_queue (d->wl);
  struct wl_display *wrapper = wl_proxy_create_wrapper (d->wl);
  wl_proxy_set_queue ((struct wl_proxy *) wrapper, w->queue);
  struct wl_registry *registry = wl_display_get_registry (wrapper);
  wl_proxy_wrapper_destroy (wrapper);
  wl_registry_add_listener (registry, &registry_listener, w);
  wl_display_roundtrip_queue (d->wl, w->queue);
  wl_registry_destroy (registry);
  if (!w->frames) {
    static int said;
    orivon_gl_say_once (&said, "this Wayland display has no orivon_frames_v1, so it cannot show what OpenGL draws");
    wl_event_queue_destroy (w->queue);
    goto fail;
  }
  d->wayland = w;
  return 0;
fail:
  free (w);
  return -1;
}

static void buffer_release (void *data, struct wl_buffer *buffer) {
  struct shown *f = data;
  wl_list_remove (&f->link);
  free (f);
  wl_buffer_destroy (buffer);
}
static const struct wl_buffer_listener buffer_listener = { buffer_release };

void orivon_wayland_close (struct orivon_display *d) {
  struct orivon_wayland *w = d->wayland;
  if (w) {
    /* libwayland ends the program when an event comes for a queue that is gone: nothing may be left on it. */
    struct shown *f, *next;
    wl_list_for_each_safe (f, next, &w->shown, link) buffer_release (f, f->buffer);
    orivon_frames_v1_destroy (w->frames);
    wl_event_queue_destroy (w->queue);
    free (w);
    d->wayland = NULL;
  }
  if (d->owns_wl && d->wl) wl_display_disconnect (d->wl), d->wl = NULL, d->owns_wl = 0;
}

void orivon_wayland_size (struct wl_egl_window *window, int *width, int *height) {
  *width = window->width, *height = window->height;
}

static void frame_done (void *data, struct wl_callback *callback, uint32_t time) {
  (void) time;
  struct orivon_surface *s = data;
  if (s->frame[0] == callback) s->frame[0] = s->frame[1], s->frame[1] = NULL;
  else if (s->frame[1] == callback) s->frame[1] = NULL;
  wl_callback_destroy (callback);
}
static const struct wl_callback_listener frame_listener = { frame_done };
/* Dispatches the queue, waiting `ms` at most for something to come: 0 when nothing did. */
static int dispatch (struct orivon_wayland *w, int ms) {
  if (wl_display_prepare_read_queue (w->display, w->queue) != 0) return wl_display_dispatch_queue_pending (w->display, w->queue) < 0 ? -1 : 1;
  wl_display_flush (w->display);
  struct pollfd ready = { wl_display_get_fd (w->display), POLLIN, 0 };
  int n = poll (&ready, 1, ms);
  if (n <= 0) {
    wl_display_cancel_read (w->display);
    return n == 0 ? 0 : errno == EINTR ? 1 : -1;
  }
  if (wl_display_read_events (w->display) < 0) return -1;
  return wl_display_dispatch_queue_pending (w->display, w->queue) < 0 ? -1 : 1;
}

EGLBoolean orivon_wayland_swap (struct orivon_surface *s) {
  struct orivon_wayland *w = s->display->wayland;
  struct wl_egl_window *window = s->window;
  if (!w) return orivon_egl_fail (EGL_BAD_SURFACE);
  /* The Worker shows what it is handed only between its other work, so what is not yet shown is bounded: one frame
   * with swap interval 1, two with none. A tab that shows nothing is waited for a second a swap. */
  while (s->frame[s->interval ? 0 : 1]) {
    int got = dispatch (w, 1000);
    if (got < 0) return orivon_egl_fail (EGL_BAD_NATIVE_WINDOW);
    if (got == 0) wl_callback_destroy (s->frame[0]), s->frame[0] = s->frame[1], s->frame[1] = NULL;
  }
  /* A window nobody sees swaps once a second, whatever the interval: a program that goes on by itself is slowed. */
  orivon_ring_throttle (orivon_gl_ring, 1000000000u);
  uint32_t frame = orivon_egl_next_frame ();
  if (orivon_egl_hand_over (s, frame) != 0) return orivon_egl_fail (EGL_CONTEXT_LOST);
  struct shown *shown = malloc (sizeof *shown);
  if (!shown) return orivon_egl_fail (EGL_BAD_ALLOC);
  struct orivon_frames_v1 *wrapper = wl_proxy_create_wrapper (w->frames);
  wl_proxy_set_queue ((struct wl_proxy *) wrapper, w->queue);
  struct wl_buffer *buffer = orivon_frames_v1_create_buffer (wrapper, orivon_ring_conn (orivon_gl_ring), frame, s->width, s->height);
  wl_proxy_wrapper_destroy (wrapper);
  shown->buffer = buffer;
  wl_list_insert (&w->shown, &shown->link);
  wl_buffer_add_listener (buffer, &buffer_listener, shown);
  {
    struct wl_surface *surface = wl_proxy_create_wrapper (window->surface);
    wl_proxy_set_queue ((struct wl_proxy *) surface, w->queue);
    struct wl_callback *callback = wl_surface_frame (surface);
    s->frame[s->frame[0] != NULL] = callback;
    wl_proxy_wrapper_destroy (surface);
    wl_callback_add_listener (callback, &frame_listener, s);
  }
  wl_surface_attach (window->surface, buffer, window->dx, window->dy);
  wl_surface_damage (window->surface, 0, 0, INT32_MAX, INT32_MAX);
  wl_surface_commit (window->surface);
  window->attached_width = s->width, window->attached_height = s->height;
  window->dx = window->dy = 0;
  wl_display_flush (w->display);
  wl_display_dispatch_queue_pending (w->display, w->queue);
  /* A resize asked during the frame takes hold for the next one, as with any EGL. */
  if (window->width != s->width || window->height != s->height) {
    orivon_wayland_size (window, &s->width, &s->height);
    orivon_egl_size (s);
  }
  return EGL_TRUE;
}

void orivon_wayland_drop (struct orivon_surface *s) {
  for (int i = 0; i < 2; i++)
    if (s->frame[i]) wl_callback_destroy (s->frame[i]), s->frame[i] = NULL;
  uint32_t *w = orivon_gl_record_plain (OP_DestroySurface, 0, 4);
  if (w) w[0] = s->id, orivon_gl_end ();
  free (s);
}
