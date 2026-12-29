/* What the files of libEGL share. */
#ifndef ORIVON_EGL_INTERNAL_H
#define ORIVON_EGL_INTERNAL_H
#define EGL_EGLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <stdint.h>
#include "internal.h"

/* The desktop build of these libraries (libGL, libgl.c) serves OpenGL through them too. */
#ifdef ORIVON_DESKTOP_GL
#define ORIVON_DESKTOP_BITS EGL_OPENGL_BIT
void orivon_libgl_current (void **state, const void *share);
void orivon_libgl_forget (void *state);
void orivon_libgl_presenting (void);
void (*orivon_libgl_proc (const char *name)) (void);
#else
#define ORIVON_DESKTOP_BITS 0
#endif

struct wl_display;
struct wl_egl_window;

struct orivon_config {
  EGLint id, red, green, blue, alpha, depth, stencil, samples;
};
#define ORIVON_CONFIGS 18
extern const struct orivon_config orivon_configs[ORIVON_CONFIGS];

struct orivon_display {
  int initialized, surfaceless;
  struct wl_display *wl;
  int owns_wl;
  struct orivon_wayland *wayland; /* egl-wayland.c, made at the first window */
  uintptr_t terminated; /* times */
};

/* A context or surface a program may name: what it passes back is looked for here before it is read. */
struct orivon_handle { struct orivon_handle *next; const void *object; };
struct orivon_handles { struct orivon_handle *first; };
void orivon_egl_add (struct orivon_handles *list, struct orivon_handle *h, const void *object);
void orivon_egl_remove (struct orivon_handles *list, struct orivon_handle *h);
int orivon_egl_known (struct orivon_handles *list, const void *object);

struct orivon_surface {
  struct orivon_handle handle;
  uint32_t id;
  struct orivon_display *display;
  const struct orivon_config *config;
  struct wl_egl_window *window; /* NULL for a pbuffer */
  int width, height, interval, destroyed, current;
  int drawn; /* since the last swap: the frame has its size */
  void *frame[2]; /* struct wl_callback of the frames not yet shown, the older first */
};

extern __thread struct orivon_surface *orivon_egl_draw, *orivon_egl_read;
extern __thread struct orivon_display *orivon_egl_display;
extern __thread EGLint orivon_egl_error;
EGLBoolean orivon_egl_fail (EGLint error);
struct orivon_display *orivon_egl_check (EGLDisplay dpy);
/* The surface named, or NULL with EGL_BAD_SURFACE: also for one destroyed and still current. */
struct orivon_surface *orivon_egl_surface (EGLSurface surface);
struct orivon_context *orivon_egl_context (EGLContext context);
/* Tells the Worker the surface's size (and makes the surface there). */
void orivon_egl_size (struct orivon_surface *s);

int orivon_wayland_open (struct orivon_display *d);
void orivon_wayland_close (struct orivon_display *d);
void orivon_wayland_size (struct wl_egl_window *window, int *width, int *height);
void orivon_egl_forget_surface (struct orivon_surface *s);
EGLBoolean orivon_wayland_swap (struct orivon_surface *s);
void orivon_wayland_drop (struct orivon_surface *s);
void orivon_egl_let_windows_go (const struct orivon_display *d);
/* Sends the Swap record: the Worker keeps the finished frame under (conn, frame). 0 when it did. */
int orivon_egl_hand_over (struct orivon_surface *s, uint32_t frame);
#endif
