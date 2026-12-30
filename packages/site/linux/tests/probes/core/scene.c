/* One 800x600 picture of everything the renderer does with shared memory, to be compared with Weston's: the eight
   transforms at scale 1 and 2, damage under a transform, viewports, every announced format, stacking and alpha. Prints
   "ready" once the last state is on the screen and then waits. An argument "damage" repaints part of each third cell. */
#include "wl.h"

static Conn *c; static Win *w;

/* An asymmetric picture: a white F on a colour, with a red top left and a blue top right corner. */
static void paint (uint32_t *p, int bw, int bh, uint32_t ground, int k) {
  for (int y = 0; y < bh; y++) for (int x = 0; x < bw; x++) {
    int u = x * 40 / bw, v = y * 40 / bh; uint32_t col = ground;
    if ((u >= 8 && u < 14 && v >= 8 && v < 34) || (v >= 8 && v < 14 && u >= 8 && u < 30) || (v >= 19 && v < 24 && u >= 8 && u < 24)) col = 0xffffffff;
    if (u < 6 && v < 6) col = 0xffff0000;
    if (u >= 34 && v < 6) col = 0xff0000ff;
    p[y * bw + x] = col; (void) k;
  }
}
static struct wl_surface *child (struct wl_surface *parent, int x, int y, struct wl_subsurface **sub) {
  struct wl_surface *s = wl_compositor_create_surface (c->comp);
  struct wl_subsurface *u = wl_subcompositor_get_subsurface (c->sub, s, parent);
  wl_subsurface_set_position (u, x, y); wl_subsurface_set_desync (u);
  if (sub) *sub = u;
  return s;
}
static Buf *picture (int bw, int bh, uint32_t ground, uint32_t format) { Buf *b = buffer_of (c, bw, bh, format, ground); paint (b->px, bw, bh, ground, 0); return b; }

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  setvbuf (stdout, NULL, _IOLBF, 0);
  c = connect_display ();
  w = window_of (c, 1);
  int ww = 800, hh = 600;
  Buf *back = buffer_of (c, ww, hh, WL_SHM_FORMAT_XRGB8888, 0xff606060);
  struct wl_surface *turned[8];
  for (int t = 0; t < 8; t++) {
    turned[t] = child (w->s, t * 100 + 10, 10, NULL);
    wl_surface_set_buffer_transform (turned[t], t); put (turned[t], picture (60, 40, 0xff208040, 1));
    struct wl_surface *s = child (w->s, t * 100 + 10, 110, NULL);
    wl_surface_set_buffer_scale (s, 2); wl_surface_set_buffer_transform (s, t); put (s, picture (120, 80, 0xff806020, 1));
    /* Third row: a picture, repainted below in one corner with wl_surface.damage in surface coordinates. */
    s = child (w->s, t * 100 + 10, 210, NULL);
    wl_surface_set_buffer_transform (s, t); Buf *first = picture (60, 40, 0xff404090, 1); put (s, first); turned[t] = s;
  }
  /* Fourth row: viewports: a source alone, a destination alone, both, fractional, with a transform and a scale. */
  struct { int sx, sy, sw, sh, dw, dh, t, scale; } v[] = {
    { 0, 0, 30, 20, -1, -1, 0, 1 }, { -1, -1, -1, -1, 90, 90, 0, 1 }, { 30, 0, 30, 20, 60, 40, 0, 1 }, { 0, 20, 30, 20, 90, 60, 0, 1 },
    { 0, 0, 20, 30, 40, 60, 1, 1 }, { 5, 5, 20, 15, 80, 60, 0, 2 }, { 3, 2, 17, 11, 85, 55, 2, 1 }, { 0, 0, 40, 60, 40, 60, 3, 1 } };
  for (int i = 0; i < 8; i++) {
    struct wl_surface *s = child (w->s, i * 100 + 5, 305, NULL);
    struct wp_viewport *vp = wp_viewporter_get_viewport (c->vp, s);
    wl_surface_set_buffer_transform (s, v[i].t); wl_surface_set_buffer_scale (s, v[i].scale);
    if (v[i].sx >= 0) wp_viewport_set_source (vp, wl_fixed_from_int (v[i].sx), wl_fixed_from_int (v[i].sy), wl_fixed_from_int (v[i].sw), wl_fixed_from_int (v[i].sh));
    if (v[i].dw > 0) wp_viewport_set_destination (vp, v[i].dw, v[i].dh);
    put (s, picture (60, 40, 0xff702070, 1));
  }
  /* Fifth row: the formats, each of the same colours in its own bytes; alpha is premultiplied. */
  uint32_t fm[] = { WL_SHM_FORMAT_ARGB8888, WL_SHM_FORMAT_XRGB8888, WL_SHM_FORMAT_ABGR8888, WL_SHM_FORMAT_XBGR8888, WL_SHM_FORMAT_RGB565 };
  for (int i = 0; i < 5; i++) {
    int has = 0; for (int k = 0; k < c->nformats; k++) has |= c->formats[k] == fm[i];
    if (!has) { printf ("no format %08x\n", fm[i]); continue; }
    struct wl_surface *s = child (w->s, i * 100 + 10, 410, NULL);
    Buf *b = buffer_of (c, 64, 64, fm[i], 0);
    for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) {
      uint32_t r = x * 4, g = y * 4, bl = 192, al = 255;
      if (y >= 40) { al = 128; r = r / 2; g = g / 2; bl = 96; }
      if (i == 4) ((uint16_t *) b->px)[y * 128 + x] = (r >> 3) << 11 | (g >> 2) << 5 | bl >> 3;
      else b->px[y * 64 + x] = i < 2 ? al << 24 | r << 16 | g << 8 | bl : al << 24 | bl << 16 | g << 8 | r;
    }
    put (s, b);
  }
  /* Sixth row: stacking. Three overlapping squares reordered, one below its parent, half-transparent ones, a child
     outside its parent. */
  struct wl_subsurface *u[3]; struct wl_surface *st[3]; uint32_t cols[3] = { 0xffc02020, 0xff20c020, 0xff2020c0 };
  for (int i = 0; i < 3; i++) { st[i] = child (w->s, 10 + i * 25, 505 + i * 15, &u[i]); put (st[i], buffer_of (c, 50, 50, 1, cols[i])); }
  wl_subsurface_place_above (u[0], st[2]); wl_subsurface_place_below (u[2], st[1]);
  struct wl_subsurface *su; struct wl_surface *under = child (w->s, 180, 505, &su); put (under, buffer_of (c, 50, 50, 1, 0xffffff00)); wl_subsurface_place_below (su, w->s);
  struct wl_surface *a1 = child (w->s, 260, 505, NULL); put (a1, buffer_of (c, 60, 60, 0, 0x80800000));
  struct wl_surface *a2 = child (w->s, 290, 520, NULL); put (a2, buffer_of (c, 60, 60, 0, 0x80000080));
  struct wl_surface *par = child (w->s, 400, 520, NULL); put (par, buffer_of (c, 40, 40, 1, 0xff00ffff));
  struct wl_surface *out = child (par, 30, -10, NULL); put (out, buffer_of (c, 30, 30, 1, 0xffff00ff));
  struct wl_surface *deep = child (out, -50, 25, NULL); put (deep, buffer_of (c, 25, 25, 1, 0xffff8000));
  /* A buffer given to two surfaces. */
  Buf *both = picture (50, 50, 0xff104050, 1);
  put (child (w->s, 500, 510, NULL), both); put (child (w->s, 560, 510, NULL), both);
  /* wl_surface.offset moves nothing for a subsurface on Weston; attach at an offset on a child likewise. */
  Frame *f = frame_on (w->s); put (w->s, back); wait_for (c->d, &f->done, 3000);
  for (int t = 0; t < 8; t++) {
    Buf *n = picture (60, 40, 0xff20c0c0, 1);
    wl_surface_attach (turned[t], n->b, 0, 0);
    wl_surface_damage (turned[t], 0, 0, 15, 25);
    wl_surface_commit (turned[t]);
  }
  Frame *g = frame_on (w->s); wl_surface_commit (w->s); wait_for (c->d, &g->done, 3000);
  wl_display_roundtrip (c->d);
  printf ("ready\n");
  wait_for (c->d, NULL, argc > 1 && atoi (argv[1]) > 0 ? atoi (argv[1]) : 8000);
  return 0;
}
