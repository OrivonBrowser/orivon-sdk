/* victim: a program that is in the middle of everything when it is killed: a window that shows every frame, a popup, a
   selection of its own, an OpenGL context, a sound being played, a name on the session bus. It says "victim whole" once all
   of them stand, and never ends by itself. */
#define _GNU_SOURCE
#include "window.h"
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <dbus/dbus.h>
#include <poll.h>
#include <pulse/simple.h>
#include <pulse/error.h>
#include <pthread.h>
#include <wayland-egl.h>

static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x803030); }
static void *play (void *arg) {
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 44100, 2 }; int error;
  pa_simple *s = pa_simple_new (NULL, "victim", PA_STREAM_PLAYBACK, NULL, "noise", &spec, NULL, NULL, &error);
  if (!s) { printf ("victim: no sound: %s\n", pa_strerror (error)); return NULL; }
  static short silence[4410];
  if (pa_simple_write (s, silence, sizeof silence, &error) < 0) printf ("victim: sound write: %s\n", pa_strerror (error));
  else printf ("victim: playing\n");
  for (;;) if (pa_simple_write (s, silence, sizeof silence, &error) < 0) return NULL;
}
static int bus (void) {
  DBusError e; dbus_error_init (&e);
  DBusConnection *c = dbus_bus_get (DBUS_BUS_SESSION, &e);
  if (!c) { printf ("victim: no bus: %s\n", e.message); return 0; }
  dbus_bus_request_name (c, "org.example.Victim", DBUS_NAME_FLAG_REPLACE_EXISTING, &e);
  dbus_bus_add_match (c, "type='signal'", &e);
  return !dbus_error_is_set (&e);
}
static EGLDisplay egl; static EGLSurface eg;
static int gl (void) {
  struct wl_surface *s = wl_compositor_create_surface (compositor);
  struct xdg_surface *xs = xdg_wm_base_get_xdg_surface (wm, s);
  struct xdg_toplevel *t = xdg_surface_get_toplevel (xs); xdg_toplevel_set_title (t, "victim gl");
  xdg_surface_add_listener (xs, &surface_listener, NULL); wl_surface_commit (s); wl_display_roundtrip (display);
  egl = eglGetDisplay ((EGLNativeDisplayType) display);
  EGLint want[] = { EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE }, ctx[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE }, n = 0;
  EGLConfig config;
  if (!eglInitialize (egl, NULL, NULL) || !eglChooseConfig (egl, want, &config, 1, &n) || !n) return 0;
  EGLContext c = eglCreateContext (egl, config, EGL_NO_CONTEXT, ctx);
  eg = eglCreateWindowSurface (egl, config, (EGLNativeWindowType) wl_egl_window_create (s, 200, 150), NULL);
  if (!eglMakeCurrent (egl, eg, eg, c)) return 0;
  eglSwapInterval (egl, 0);
  return 1;
}
int main (void) {
  width = 200; height = 150;
  open_window ("victim");
  while (!configured) if (wl_display_dispatch (display) < 0) return 2;
  /* a popup */
  struct wl_surface *ps = wl_compositor_create_surface (compositor);
  struct xdg_surface *px = xdg_wm_base_get_xdg_surface (wm, ps);
  struct xdg_positioner *p = xdg_wm_base_create_positioner (wm);
  xdg_positioner_set_size (p, 80, 40); xdg_positioner_set_anchor_rect (p, 0, 0, 10, 10);
  struct xdg_popup *popup = xdg_surface_get_popup (px, xsurface, p);
  xdg_surface_add_listener (px, &surface_listener, NULL); wl_surface_commit (ps); wl_display_roundtrip (display);
  show (ps, 80, 40, draw);
  int have_gl = gl (), have_bus = bus ();
  pthread_t th; pthread_create (&th, NULL, play, NULL);
  printf ("victim whole gl=%d bus=%d\n", have_gl, have_bus);
  for (int f = 0;; f++) {
    redraw ();
    if (have_gl) { glClearColor (0, (f % 50) / 50.f, 0, 1); glClear (GL_COLOR_BUFFER_BIT); eglSwapBuffers (egl, eg); }
    if (wl_display_roundtrip (display) < 0) { printf ("victim: the display ended it\n"); return 3; }
    usleep (10000);
  }
}
