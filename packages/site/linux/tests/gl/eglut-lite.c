/* The part of mesa-demos' eglut that es2gears uses, over xdg-shell alone: eglut's own window needs libdecor and
 * xkbcommon, which have nothing to do with what is tested. */
#include <EGL/egl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <wayland-client.h>
#include <wayland-egl.h>
#include "eglut.h"
#include "xdg-shell-client-protocol.h"

static struct wl_compositor *compositor;
static struct xdg_wm_base *shell;
static struct wl_display *display;
static struct wl_egl_window *window;
struct wl_surface *eglut_lite_surface; /* for a test that asks for frame callbacks of its own */
static int width = 300, height = 300, configured;
static EGLDisplay dpy;
static EGLSurface surface;
static EGLContext context;
static EGLUTdisplayCB draw;
static EGLUTreshapeCB reshape;
static EGLUTidleCB idle;

static void ping (void *data, struct xdg_wm_base *base, uint32_t serial) { (void) data; xdg_wm_base_pong (base, serial); }
static const struct xdg_wm_base_listener pings = { ping };
static void global (void *data, struct wl_registry *r, uint32_t name, const char *interface, uint32_t version) {
  (void) data, (void) version;
  if (!strcmp (interface, "wl_compositor")) compositor = wl_registry_bind (r, name, &wl_compositor_interface, 1);
  if (!strcmp (interface, "xdg_wm_base")) shell = wl_registry_bind (r, name, &xdg_wm_base_interface, 1), xdg_wm_base_add_listener (shell, &pings, NULL);
}
static void removed (void *data, struct wl_registry *r, uint32_t name) { (void) data, (void) r, (void) name; }
static const struct wl_registry_listener registry = { global, removed };
static void surface_configure (void *data, struct xdg_surface *s, uint32_t serial) { (void) data; xdg_surface_ack_configure (s, serial); configured = 1; }
static const struct xdg_surface_listener surfaces = { surface_configure };
static void toplevel_configure (void *data, struct xdg_toplevel *t, int32_t w, int32_t h, struct wl_array *states) {
  (void) data, (void) t, (void) states;
  if (w <= 0 || h <= 0 || (w == width && h == height)) return;
  width = w, height = h;
  if (window) wl_egl_window_resize (window, w, h, 0, 0);
  if (reshape) reshape (w, h);
}
static void toplevel_close (void *data, struct xdg_toplevel *t) { (void) data, (void) t; exit (0); }
static const struct xdg_toplevel_listener toplevels = { .configure = toplevel_configure, .close = toplevel_close };

void eglutInitAPIMask (int mask) { (void) mask; }
void eglutInitWindowSize (int w, int h) { width = w, height = h; }
void eglutInit (int argc, char **argv) {
  (void) argc, (void) argv;
  setvbuf (stdout, NULL, _IOLBF, 0);
  if (!(display = wl_display_connect (NULL))) { fprintf (stderr, "no display\n"); exit (1); }
  struct wl_registry *r = wl_display_get_registry (display);
  wl_registry_add_listener (r, &registry, NULL);
  wl_display_roundtrip (display);
  dpy = eglGetDisplay ((EGLNativeDisplayType) display);
  if (!compositor || !shell || !eglInitialize (dpy, NULL, NULL)) { fprintf (stderr, "no EGL on this display\n"); exit (1); }
}
/* A program for desktop OpenGL asks for that in place of OpenGL ES 2 (-DEGLUT_DESKTOP). */
#ifdef EGLUT_DESKTOP
#define RENDERABLE EGL_OPENGL_BIT
#define CONTEXT_VERSION
#else
#define RENDERABLE EGL_OPENGL_ES2_BIT
#define CONTEXT_VERSION EGL_CONTEXT_CLIENT_VERSION, 2,
#endif
int eglutCreateWindow (const char *title) {
#ifdef EGLUT_DESKTOP
  eglBindAPI (EGL_OPENGL_API);
#endif
  const EGLint want[] = { EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_DEPTH_SIZE, 24, EGL_RENDERABLE_TYPE, RENDERABLE, EGL_NONE };
  const EGLint version[] = { CONTEXT_VERSION EGL_NONE };
  EGLConfig config;
  EGLint n = 0;
  if (!eglChooseConfig (dpy, want, &config, 1, &n) || !n) exit (1);
  context = eglCreateContext (dpy, config, EGL_NO_CONTEXT, version);
  struct wl_surface *s = eglut_lite_surface = wl_compositor_create_surface (compositor);
  struct xdg_surface *xs = xdg_wm_base_get_xdg_surface (shell, s);
  struct xdg_toplevel *t = xdg_surface_get_toplevel (xs);
  xdg_surface_add_listener (xs, &surfaces, NULL);
  xdg_toplevel_add_listener (t, &toplevels, NULL);
  xdg_toplevel_set_title (t, title);
  wl_surface_commit (s);
  while (!configured && wl_display_dispatch (display) >= 0) {}
  window = wl_egl_window_create (s, width, height);
  surface = eglCreateWindowSurface (dpy, config, (EGLNativeWindowType) window, NULL);
  if (!context || !surface || !eglMakeCurrent (dpy, surface, surface, context)) { fprintf (stderr, "no window\n"); exit (1); }
  return 0;
}
int eglutGet (int state) {
  (void) state;
  static long long first;
  struct timeval now;
  gettimeofday (&now, NULL);
  long long ms = (long long) now.tv_sec * 1000 + now.tv_usec / 1000;
  if (!first) first = ms;
  return (int) (ms - first);
}
void eglutDisplayFunc (EGLUTdisplayCB f) { draw = f; }
void eglutReshapeFunc (EGLUTreshapeCB f) { reshape = f; }
void eglutIdleFunc (EGLUTidleCB f) { idle = f; }
void eglutKeyboardFunc (EGLUTkeyboardCB f) { (void) f; }
void eglutSpecialFunc (EGLUTspecialCB f) { (void) f; }
void eglutPostRedisplay (void) {}
void eglutMainLoop (void) {
  if (reshape) reshape (width, height);
  for (;;) {
    if (wl_display_dispatch_pending (display) < 0) break;
    if (idle) idle ();
    if (draw) draw ();
    if (!eglSwapBuffers (dpy, surface)) break;
  }
}
