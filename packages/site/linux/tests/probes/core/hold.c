/* Several commits of one surface before a frame is drawn: the last one is shown, every buffer comes back, partial damage
   of two commits adds up, and an unmap or a destroy in the middle is obeyed. The last picture: red at 0,0, blue at
   300,0, green elsewhere. */
#include "wl.h"

static void paint (Buf *b, int x, int y, int w, int h, uint32_t colour) {
  for (int j = y; j < y + h; j++) for (int i = x; i < x + w; i++) b->px[j * b->w + i] = colour;
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  Conn *c = connect_display ();
  Win *w = window_of (c, 1);
  Buf *b[4]; for (int i = 0; i < 4; i++) b[i] = buffer_of (c, 800, 600, 1, 0xff000000 | (i * 60) << 16);
  int sent[4] = {0};
  for (int round = 0; round < 40; round++) {
    Frame *f = frame_on (w->s);
    for (int i = 0; i < 4; i++) { put (w->s, b[i]); sent[i]++; }
    wait_for (c->d, &f->done, 3000);
  }
  wl_display_roundtrip (c->d); wait_for (c->d, NULL, 500);
  check ("hold.burst.every_buffer_released", b[0]->released == sent[0] && b[1]->released == sent[1] && b[2]->released == sent[2] && b[3]->released >= sent[3] - 1,
         "released %d %d %d %d of %d", b[0]->released, b[1]->released, b[2]->released, b[3]->released, sent[0]);

  /* A subsurface committed twice and then unmapped within one frame shows nothing. */
  struct wl_surface *s = wl_compositor_create_surface (c->comp);
  struct wl_subsurface *ss = wl_subcompositor_get_subsurface (c->sub, s, w->s);
  wl_subsurface_set_desync (ss); wl_subsurface_set_position (ss, 500, 300);
  Buf *w1 = buffer_of (c, 100, 100, 1, 0xffffffff), *w2 = buffer_of (c, 100, 100, 1, 0xffffff00);
  put (w->s, b[0]); wl_surface_commit (w->s);
  put (s, w1); put (s, w2);
  wl_surface_attach (s, NULL, 0, 0); wl_surface_commit (s);
  Frame *f = frame_on (w->s); wl_surface_damage (w->s, 0, 0, 1, 1); wl_surface_commit (w->s); wait_for (c->d, &f->done, 3000);
  wait_for (c->d, NULL, 500);
  check ("hold.unmap.buffers_released", w1->released == 1 && w2->released == 1, "released %d %d", w1->released, w2->released);

  /* Destroyed with commits waiting: nothing hangs, and what was never read comes back. */
  struct wl_surface *gone = wl_compositor_create_surface (c->comp);
  struct wl_subsurface *gs = wl_subcompositor_get_subsurface (c->sub, gone, w->s);
  wl_subsurface_set_desync (gs); wl_subsurface_set_position (gs, 500, 450);
  Buf *g1 = buffer_of (c, 100, 100, 1, 0xffff00ff), *g2 = buffer_of (c, 100, 100, 1, 0xff00ffff);
  put (gone, g1); put (gone, g2); wl_surface_destroy (gone); wl_subsurface_destroy (gs);
  wl_display_roundtrip (c->d); wait_for (c->d, NULL, 500);
  check ("hold.destroy.no_error", wl_display_get_error (c->d) == 0, "error %d", wl_display_get_error (c->d));

  /* Two partial commits of one buffer before a frame: both parts arrive. */
  Buf *p = buffer_of (c, 800, 600, 1, 0xff00ff00);
  f = frame_on (w->s); put (w->s, p); wait_for (c->d, &f->done, 3000);
  wait_for (c->d, NULL, 200);
  f = frame_on (w->s);
  paint (p, 0, 0, 100, 100, 0xffff0000); wl_surface_attach (w->s, p->b, 0, 0); wl_surface_damage (w->s, 0, 0, 100, 100); wl_surface_commit (w->s);
  paint (p, 300, 0, 100, 100, 0xff0000ff); wl_surface_attach (w->s, p->b, 0, 0); wl_surface_damage (w->s, 300, 0, 100, 100); wl_surface_commit (w->s);
  wait_for (c->d, &f->done, 3000);
  check ("hold.damage.adds_up.sent", wl_display_get_error (c->d) == 0, "error");
  printf ("ready\n");
  wait_for (c->d, NULL, argc > 1 ? atoi (argv[1]) : 8000);
  printf ("done hold\n");
  return 0;
}
