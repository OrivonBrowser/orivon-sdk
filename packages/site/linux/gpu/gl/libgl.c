/* libGL: desktop OpenGL 2.1 by gl4es over the OpenGL ES of this folder. The ES calls underneath are built under
 * other names (orivon_es_gl...), so that the program's gl... calls are gl4es's. This file is built without them. */
#include <EGL/egl.h>
#include <GL/gl.h>
#include <gl4esinit.h>
#include <stdlib.h>

void (*orivon_es_proc (const char *name)) (void);

static void *es (const char *name) { return (void *) orivon_es_proc (name); }

static void size (int *width, int *height) {
  EGLint w = 0, h = 0;
  eglQuerySurface (eglGetCurrentDisplay (), eglGetCurrentSurface (EGL_DRAW), EGL_WIDTH, &w);
  eglQuerySurface (eglGetCurrentDisplay (), eglGetCurrentSurface (EGL_DRAW), EGL_HEIGHT, &h);
  *width = w, *height = h;
}

static int started;

void orivon_libgl_current (void) {
  if (started) return;
  started = 1;
  setenv ("LIBGL_NOBANNER", "1", 0);
  set_getprocaddress (es);
  set_getmainfbsize (size);
  initialize_gl4es ();
}

/* What gl4es has held back goes to the frame before it is shown. */
void orivon_libgl_presenting (void) {
  if (started) glFlush ();
}

void (*orivon_libgl_proc (const char *name)) (void) { return (void (*) (void)) gl4es_GetProcAddress (name); }
