/* The renderer at its edges: "many" opens 100 toplevels and 300 subsurfaces; "big" shows a 4096x4096 buffer and a
   16384-wide one; "pace" counts frame callbacks a second; "anim <seconds>" changes a whole surface at every frame; "size" repaints at every configure and says
   the size. */
#include "wl.h"

static Conn *c;

static int shown (struct wl_surface *s) { Frame *f = frame_on (s); wl_surface_commit (s); wait_for (c->d, &f->done, 8000); return f->done; }

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  c = connect_display ();
  const char *mode = argc > 1 ? argv[1] : "many";
  if (!strcmp (mode, "many")) {
    Win *w[100]; int made = 0;
    for (int i = 0; i < 100; i++) { w[i] = window_of (c, 0); made += w[i]->configured; Buf *b = buffer_of (c, 120, 80, 1, 0xff000000 | (i * 2) << 16 | 0x40 << 8 | (255 - i * 2)); put (w[i]->s, b); if (i % 10 == 9) wl_display_roundtrip (c->d); }
    check ("stress.windows.100.configured", made == 100, "%d configured", made);
    check ("stress.windows.100.drawn", shown (w[99]->s), "no frame");
    for (int i = 0; i < 250; i++) {
      struct wl_surface *s = wl_compositor_create_surface (c->comp); struct wl_subsurface *u = wl_subcompositor_get_subsurface (c->sub, s, w[99]->s);
      wl_subsurface_set_position (u, (i % 20) * 6, (i / 20) * 5); wl_subsurface_set_desync (u); Buf *b = buffer_of (c, 5, 4, 1, 0xffffff00); put (s, b);
      if (i % 50 == 49) wl_display_roundtrip (c->d);
    }
    check ("stress.subsurfaces.250", shown (w[99]->s) && !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
    printf ("ready\n"); wait_for (c->d, NULL, 4000);
    for (int i = 0; i < 100; i++) { xdg_toplevel_destroy (w[i]->t); xdg_surface_destroy (w[i]->x); wl_surface_destroy (w[i]->s); }
    wl_display_roundtrip (c->d);
    check ("stress.windows.100.destroyed", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  } else if (!strcmp (mode, "big")) {
    Win *w = window_of (c, 0);
    Buf *b = buffer_of (c, 4096, 4096, 1, 0xff0060c0);
    for (int y = 0; y < 100; y++) for (int x = 0; x < 100; x++) b->px[y * 4096 + x] = 0xffffff00;
    put (w->s, b);
    check ("stress.surface.4096x4096", shown (w->s) && !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
    printf ("ready\n"); wait_for (c->d, NULL, 3000);
    Buf *wide = buffer_of (c, 16384, 32, 1, 0xff00ff00); put (w->s, wide);
    int f = shown (w->s);
    check ("stress.surface.16384x32.refused_or_shown", !wl_display_get_error (c->d), "error %d frame %d", wl_display_get_error (c->d), f);
    Buf *one = buffer_of (c, 1, 1, 1, 0xffff0000); put (w->s, one);
    check ("stress.surface.1x1", shown (w->s), "no frame");
  } else if (!strcmp (mode, "anim")) {
    int seconds = argc > 2 ? atoi (argv[2]) : 20;
    Win *w = window_of (c, 1);
    Buf *b[3]; for (int i = 0; i < 3; i++) { b[i] = buffer_of (c, 800, 600, 1, 0); b[i]->released = 1; }
    long long end = now_ms () + seconds * 1000LL, t0 = now_ms (); int frames = 0, stalls = 0;
    while (now_ms () < end) {
      int k = -1; for (int i = 0; i < 3; i++) if (b[i]->released) { k = i; break; }
      if (k < 0) { stalls++; wait_for (c->d, &b[0]->released, 1000); if (stalls > 100) break; continue; }
      b[k]->released = 0;
      for (int i = 0; i < 800 * 600; i++) b[k]->px[i] = 0xff000000 | (uint32_t) (frames * 3 + i / 4000);
      Frame *f = frame_on (w->s); put (w->s, b[k]); long long at = now_ms (); if (!wait_for (c->d, &f->done, 25000)) { printf ("no frame after %d\n", frames); break; }
      if (!frames) printf ("first frame after %lld ms\n", now_ms () - at);
      frames++;
    }
    double s = (now_ms () - t0) / 1000.0;
    check ("stress.anim", frames > seconds * 5 && !wl_display_get_error (c->d), "%d frames in %.0f s", frames, s);
    printf ("anim %d frames %.1f fps\n", frames, frames / s);
  } else if (!strcmp (mode, "pace")) {
    /* Frames a second, told once a second: a hidden tab gets none or few, and they go on when it is looked at. */
    Win *w = window_of (c, 0); Buf *b = buffer_of (c, 200, 150, 1, 0xff203040);
    long long end = now_ms () + 24000, mark = now_ms () + 1000; int n = 0, second = 0;
    Frame *f = frame_on (w->s); put (w->s, b);
    while (now_ms () < end) {
      if (wait_for (c->d, &f->done, 100) < 0) break;
      if (f->done) { n++; free (f); f = frame_on (w->s); wl_surface_damage (w->s, 0, 0, 1, 1); wl_surface_commit (w->s); }
      if (now_ms () >= mark) { printf ("second %d frames %d\n", ++second, n); n = 0; mark += 1000; }
    }
    check ("stress.pace", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  } else {
    /* "zoom" keeps the window maximized: a fullscreen page holds every key, the browser's zoom keys too. */
    int held = strcmp (mode, "zoom") != 0;
    Win *w = window_of (c, held);
    if (!held) { xdg_toplevel_set_maximized (w->t); wl_surface_commit (w->s); }
    int lw = 0, lh = 0, n = 0; long long end = now_ms () + 20000;
    while (now_ms () < end) {
      if (w->w != lw || w->h != lh) {
        lw = w->w; lh = w->h; Buf *b = buffer_of (c, lw, lh, 1, 0xff008040);
        for (int i = 0; i < lw; i++) b->px[i] = b->px[(lh - 1) * lw + i] = 0xffffff00;
        put (w->s, b); printf ("size %d %dx%d at %lld\n", ++n, lw, lh, now_ms () - (end - 20000));
      }
      if (wait_for (c->d, NULL, 100) < 0) break;
    }
    check ("stress.resize", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  }
  printf ("done stress\n");
  return 0;
}
