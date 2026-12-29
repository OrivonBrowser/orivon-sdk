/* A buffer destroyed (with its pool) between attach and commit, and while shown, and while a synchronized subsurface
   keeps it. Weston then commits no buffer. Says what each commit did: "frame" if the surface was drawn again. */
#include "wl.h"

static Conn *c;

static void shot (const char *name) { wl_display_roundtrip (c->d); printf ("%s\n", name); wait_for (c->d, NULL, 6000); }

static void gone (Buf *b) { wl_buffer_destroy (b->b); wl_shm_pool_destroy (b->pool); memset (b->px, 0x55, b->size); munmap (b->px, b->size); close (b->fd); }

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  c = connect_display ();
  Win *w = window_of (c, 0);
  Buf *green = buffer_of (c, 300, 200, 1, 0xff00ff00);
  put (w->s, green); shot ("green");
  gone (green); wl_surface_damage_buffer (w->s, 0, 0, 300, 200); wl_surface_commit (w->s); shot ("shown-destroyed");
  Buf *red = buffer_of (c, 300, 200, 1, 0xffff0000);
  wl_surface_attach (w->s, red->b, 0, 0); gone (red); wl_surface_commit (w->s); shot ("pending-destroyed");
  check ("core.buffer.destroyed", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  printf ("done destroyed\n");
  return 0;
}
