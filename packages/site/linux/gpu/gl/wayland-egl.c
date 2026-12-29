/* libwayland-egl: the window a program hands to EGL, laid out as wayland-egl-backend.h says. */
#include <stdlib.h>
#include <wayland-client.h>
#include <wayland-egl-backend.h>
#include <wayland-egl-core.h>

struct wl_egl_window *wl_egl_window_create (struct wl_surface *surface, int width, int height) {
  if (width <= 0 || height <= 0) return NULL;
  struct wl_egl_window *w = calloc (1, sizeof *w);
  if (!w) return NULL;
  struct wl_egl_window init = { .version = WL_EGL_WINDOW_VERSION, .width = width, .height = height, .surface = surface };
  return __builtin_memcpy (w, &init, sizeof init);
}
void wl_egl_window_destroy (struct wl_egl_window *w) {
  if (!w) return;
  if (w->destroy_window_callback) w->destroy_window_callback (w->driver_private);
  free (w);
}
void wl_egl_window_resize (struct wl_egl_window *w, int width, int height, int dx, int dy) {
  if (!w || width <= 0 || height <= 0) return;
  w->width = width, w->height = height, w->dx = dx, w->dy = dy;
  if (w->resize_callback) w->resize_callback (w, w->driver_private);
}
void wl_egl_window_get_attached_size (struct wl_egl_window *w, int *width, int *height) {
  if (width) *width = w->attached_width;
  if (height) *height = w->attached_height;
}
