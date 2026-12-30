/* wl_surface.offset on a subsurface, and release requests: where the child is drawn is compared with Weston's picture. */
#include "wl.h"

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  Conn *c = connect_display ();
  Win *w = window_of (c, 1);
  struct wl_surface *s = wl_compositor_create_surface (c->comp);
  struct wl_subsurface *u = wl_subcompositor_get_subsurface (c->sub, s, w->s);
  wl_subsurface_set_position (u, 100, 100); wl_subsurface_set_desync (u);
  put (s, buffer_of (c, 50, 50, 1, 0xffff0000));
  Frame *f = frame_on (w->s); put (w->s, buffer_of (c, 800, 600, 1, 0xff404040)); wait_for (c->d, &f->done, 3000);
  if (wl_proxy_get_version ((struct wl_proxy *) s) >= 5) { wl_surface_offset (s, 80, 40); wl_surface_commit (s); }
  Frame *g = frame_on (w->s); wl_surface_commit (w->s); wait_for (c->d, &g->done, 3000);
  printf ("ready\n");
  wait_for (c->d, NULL, 5000);
  wl_output_release (c->out); wl_display_roundtrip (c->d);
  check ("wl_output.request.release", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  printf ("done offset\n");
  return 0;
}
