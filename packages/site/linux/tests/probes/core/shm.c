/* The ways a program fills shared memory, each a 100x100 square of its own colour, to be compared with Weston's
   picture: written and never mapped, mapped again after the pool grew, moved by mremap, a buffer at an odd offset with
   a padded stride, and drawn into after attach but before commit. */
#include "wl.h"

static Conn *c; static struct wl_surface *root;
static void place (int i, struct wl_buffer *b) {
  struct wl_surface *s = wl_compositor_create_surface (c->comp);
  struct wl_subsurface *u = wl_subcompositor_get_subsurface (c->sub, s, root);
  wl_subsurface_set_position (u, 20 + i * 120, 40); wl_subsurface_set_desync (u);
  wl_surface_attach (s, b, 0, 0); wl_surface_damage (s, 0, 0, 100, 100); wl_surface_commit (s);
}
static void fill (uint32_t *p, int n, uint32_t v) { for (int i = 0; i < n; i++) p[i] = v; }
static int memory (size_t size) { int fd = memfd_create ("shm", MFD_CLOEXEC); if (fd < 0 || ftruncate (fd, size) < 0) { perror ("memfd"); exit (1); } return fd; }
static uint32_t *map (int fd, size_t size) { void *p = mmap (NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0); if (p == MAP_FAILED) { perror ("mmap"); exit (1); } return p; }

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  c = connect_display ();
  Win *w = window_of (c, 1); root = w->s;
  const size_t one = 100 * 100 * 4;
  uint32_t line[100 * 100];
  /* 0: written, never mapped. */
  int fd = memory (one); fill (line, 100 * 100, 0xffff0000);
  if (write (fd, line, one) != (ssize_t) one) perror ("write");
  place (0, wl_shm_pool_create_buffer (wl_shm_create_pool (c->shm, fd, one), 0, 100, 100, 400, 1));
  /* 1: the pool grows, the program maps the larger file afresh and draws past the old end. */
  fd = memory (one); uint32_t *p = map (fd, one); struct wl_shm_pool *pool = wl_shm_create_pool (c->shm, fd, one);
  fill (p, 100 * 100, 0xff000000); munmap (p, one);
  if (ftruncate (fd, one * 2)) perror ("ftruncate");
  p = map (fd, one * 2); wl_shm_pool_resize (pool, one * 2); fill (p + 100 * 100, 100 * 100, 0xff00ff00);
  place (1, wl_shm_pool_create_buffer (pool, one, 100, 100, 400, 1));
  /* 2: the same with mremap. */
  fd = memory (one); p = map (fd, one); pool = wl_shm_create_pool (c->shm, fd, one);
  if (ftruncate (fd, one * 8)) perror ("ftruncate");
  p = mremap (p, one, one * 8, MREMAP_MAYMOVE);
  if (p == MAP_FAILED) { check ("shm.mremap", 0, "%s", strerror (errno)); }
  else { wl_shm_pool_resize (pool, one * 8); fill (p + 7 * 100 * 100, 100 * 100, 0xff0000ff); place (2, wl_shm_pool_create_buffer (pool, 7 * one, 100, 100, 400, 1)); }
  /* 3: an offset that is no multiple of a pixel row, a stride wider than the picture. */
  size_t big = 6 + 100 * 412;
  fd = memory (big + 2); p = map (fd, big + 2); uint8_t *bytes = (uint8_t *) p;
  for (int y = 0; y < 100; y++) for (int x = 0; x < 100; x++) { uint32_t v = 0xffffff00; memcpy (bytes + 6 + y * 412 + x * 4, &v, 4); }
  place (3, wl_shm_pool_create_buffer (wl_shm_create_pool (c->shm, fd, big), 6, 100, 100, 412, 1));
  /* 4: drawn after the attach and before the commit. */
  Buf *late = buffer_of (c, 100, 100, 1, 0xff000000);
  { struct wl_surface *s = wl_compositor_create_surface (c->comp); struct wl_subsurface *u = wl_subcompositor_get_subsurface (c->sub, s, root);
    wl_subsurface_set_position (u, 500, 40); wl_subsurface_set_desync (u);
    wl_surface_attach (s, late->b, 0, 0); wl_display_roundtrip (c->d); fill (late->px, 100 * 100, 0xff00ffff); wl_surface_damage (s, 0, 0, 100, 100); wl_surface_commit (s); }
  Frame *f = frame_on (root); put (root, buffer_of (c, 800, 600, 1, 0xff404040)); wait_for (c->d, &f->done, 3000);
  wl_display_roundtrip (c->d);
  check ("shm.no_error", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  printf ("ready\n");
  wait_for (c->d, NULL, 30000);
  return 0;
}
