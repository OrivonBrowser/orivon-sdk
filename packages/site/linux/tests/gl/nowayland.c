/* In place of egl-wayland.c where there is no display: pbuffers only. */
#include <stdlib.h>
#include "egl.h"
int orivon_wayland_open (struct orivon_display *d) { (void) d; return -1; }
void orivon_wayland_close (struct orivon_display *d) { (void) d; }
void orivon_wayland_size (struct wl_egl_window *window, int *width, int *height) { (void) window, (void) width, (void) height; }
EGLBoolean orivon_wayland_swap (struct orivon_surface *s) { (void) s; return EGL_FALSE; }
void orivon_wayland_drop (struct orivon_surface *s) {
  uint32_t *w = orivon_gl_record_plain (OP_DestroySurface, 0, 4);
  if (w) w[0] = s->id, orivon_gl_end ();
  free (s);
}
