/* As tests/vk/surface.c, for EGL: the display connection of EGL is ended while a frame of its window is still held. */
#include "native.h"
#include "../vk/native/display.h"
#include <wayland-egl.h>

int main (void) {
  struct wl_surface *window;
  struct wl_display *display = open_display (&window);
  EGLDisplay d = eglGetDisplay ((EGLNativeDisplayType) display);
  assert (eglInitialize (d, NULL, NULL));
  EGLContext c = context (d, 3, 0);
  struct wl_egl_window *w = wl_egl_window_create (window, 8, 8);
  EGLSurface s = eglCreateWindowSurface (d, &orivon_configs[1], (EGLNativeWindowType) w, NULL);
  assert (c && s && eglMakeCurrent (d, s, s, c) && eglSwapBuffers (d, s));
  wl_display_roundtrip (display);
  eglMakeCurrent (d, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
  eglDestroySurface (d, s);
  eglTerminate (d);
  wl_surface_destroy (window);
  CHECK ("the program goes on after EGL and its window are gone", wl_display_roundtrip (display) >= 0 && wl_display_roundtrip (display) >= 0);
  return failed;
}
