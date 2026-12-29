/* A program that swaps with no vsync, as testsprite2 does: what it hands over must stay near what is shown. With no
 * bound the decoder works off an endless backlog, the renderer's frame never comes and the canvas stays blank. */
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <stdio.h>
#include <stdlib.h>
#include <wayland-client.h>
#include "eglut.h"

extern struct wl_surface *eglut_lite_surface;
static int swaps, shown, waiting;

static void done (void *data, struct wl_callback *callback, uint32_t time) {
  (void) data, (void) time;
  wl_callback_destroy (callback);
  waiting = 0, shown++;
}
static const struct wl_callback_listener listener = { done };

static void draw (void) {
  if (!swaps) eglSwapInterval (eglGetCurrentDisplay (), 0);
  if (!waiting) wl_callback_add_listener (wl_surface_frame (eglut_lite_surface), &listener, NULL), waiting = 1;
  glClearColor ((swaps & 63) / 63.0f, 0.5f, 0.2f, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  swaps++;
  if (eglutGet (EGLUT_ELAPSED_TIME) < 4000) return;
  /* Each callback counted stands for a shown frame. Two swaps may be on their way for one, and one more falls
   * between its answer and the next request: three at most, where with no bound there are hundreds. */
  int ok = shown >= 20 && swaps <= 3 * shown + 4;
  printf ("%s: %d swaps, %d frames shown in 4 s\n", ok ? "PASS" : "FAIL", swaps, shown);
  exit (!ok);
}

int main (int argc, char **argv) {
  eglutInitWindowSize (300, 300);
  eglutInitAPIMask (EGLUT_OPENGL_ES2_BIT);
  eglutInit (argc, argv);
  eglutCreateWindow ("unthrottled");
  eglutDisplayFunc (draw);
  eglutMainLoop ();
  return 0;
}
