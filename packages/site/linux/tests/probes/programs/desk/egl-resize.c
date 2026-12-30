/* wl_egl_window_resize between frames: the next frame drawn and swapped has the new size, as under Mesa. Prints one line. */
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <stdio.h>
#include <wayland-client.h>
#include <wayland-egl.h>
#include <string.h>
#include "xdg-shell-client-protocol.h"

static struct wl_compositor *compositor; static struct xdg_wm_base *wm;
static void add (void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t v) {
  if (!strcmp (i, "wl_compositor")) compositor = wl_registry_bind (r, name, &wl_compositor_interface, 3);
  else if (!strcmp (i, "xdg_wm_base")) wm = wl_registry_bind (r, name, &xdg_wm_base_interface, 1);
}
static void gone (void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener listener = { add, gone };
static void configure (void *d, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure (s, serial); }
static const struct xdg_surface_listener surface_listener = { configure };

int main (void) {
  struct wl_display *wl = wl_display_connect (NULL);
  wl_registry_add_listener (wl_display_get_registry (wl), &listener, NULL);
  wl_display_roundtrip (wl);
  struct wl_surface *surface = wl_compositor_create_surface (compositor);
  struct xdg_surface *xs = xdg_wm_base_get_xdg_surface (wm, surface);
  xdg_surface_add_listener (xs, &surface_listener, NULL);
  xdg_surface_get_toplevel (xs);
  wl_surface_commit (surface);
  wl_display_roundtrip (wl);
  EGLDisplay dpy = eglGetDisplay ((EGLNativeDisplayType) wl); eglInitialize (dpy, NULL, NULL);
  EGLint want[] = { EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE }, n;
  EGLConfig config; eglChooseConfig (dpy, want, &config, 1, &n);
  EGLint two[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };
  EGLContext context = eglCreateContext (dpy, config, EGL_NO_CONTEXT, two);
  struct wl_egl_window *window = wl_egl_window_create (surface, 640, 480);
  EGLSurface egl = eglCreateWindowSurface (dpy, config, (EGLNativeWindowType) window, NULL);
  eglMakeCurrent (dpy, egl, egl, context);
  glClearColor (1, 0, 0, 1); glClear (GL_COLOR_BUFFER_BIT); eglSwapBuffers (dpy, egl);
  wl_display_roundtrip (wl);
  wl_egl_window_resize (window, 320, 200, 0, 0);
  glViewport (0, 0, 320, 200); glClearColor (0, 1, 0, 1); glClear (GL_COLOR_BUFFER_BIT); eglSwapBuffers (dpy, egl);
  int w = 0, h = 0; wl_egl_window_get_attached_size (window, &w, &h);
  printf ("%s egl-resize: the frame after the resize is %dx%d\n", w == 320 && h == 200 ? "ok" : "not ok", w, h);
  return !(w == 320 && h == 200);
}
