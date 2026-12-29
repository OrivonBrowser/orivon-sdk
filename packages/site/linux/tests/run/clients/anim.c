/* A window that changes at every frame the compositor asks for: --scroll is a terminal that scrolls (the whole window is
   new), without it a square moves over a still window (two small pieces are new). Two buffers, mapped once. */
#include "window.h"

#include <time.h>
static int scroll, tick, stats, unpaced, committed, done;
static double sent, waited, first;
static double now (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static struct wl_buffer *buffers[2]; static uint32_t *memory[2]; static int busy[2], made;

static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x202020); }
static void released (void *data, struct wl_buffer *buffer) { *(int *) data = 0; }
static const struct wl_buffer_listener again = { released };

static void allocate (void) {
  size_t size = (size_t) width * height * 4;
  int fd = memfd_create ("frames", MFD_CLOEXEC);
  if (fd < 0 || ftruncate (fd, size * 2) < 0) { perror ("memfd"); exit (1); }
  uint32_t *all = mmap (NULL, size * 2, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  if (all == MAP_FAILED) { perror ("mmap"); exit (1); }
  struct wl_shm_pool *pool = wl_shm_create_pool (shm, fd, size * 2);
  for (int i = 0; i < 2; i++) {
    memory[i] = all + i * (size_t) width * height;
    buffers[i] = wl_shm_pool_create_buffer (pool, i * size, width, height, width * 4, WL_SHM_FORMAT_XRGB8888);
    wl_buffer_add_listener (buffers[i], &again, &busy[i]);
    draw (memory[i], width, height);
  }
  wl_shm_pool_destroy (pool); close (fd);
  made = 1;
}

static void frame (void *data, struct wl_callback *callback, uint32_t time);
static const struct wl_callback_listener frames = { frame };
static int last[2][2];

static void step (void) {
  int i = busy[0] ? 1 : 0;
  if (unpaced && busy[0] && busy[1]) return;
  uint32_t *p = memory[i];
  tick++;
  if (scroll) {
    int row = 16;
    memmove (p, p + (size_t) width * row, (size_t) width * (height - row) * 4);
    rect (p, width, height, 0, height - row, width, row, 0x202020);
    for (int c = 0; c < width / 9; c++) if ((c * 7 + tick * 3) % 11 > 3) rect (p, width, height, c * 9 + 2, height - 13, 6, 10, 0xd8dee9);
    wl_surface_damage_buffer (surface, 0, 0, width, height);
  } else {
    int x = tick * 9 % (width - 100), y = height / 2;
    rect (p, width, height, last[i][0], last[i][1], 100, 100, 0x202020);
    rect (p, width, height, x, y, 100, 100, 0x88c0d0);
    wl_surface_damage_buffer (surface, last[i ^ 1][0], last[i ^ 1][1], 100, 100);
    wl_surface_damage_buffer (surface, x, y, 100, 100);
    last[i][0] = x; last[i][1] = y;
  }
  if (!unpaced) wl_callback_add_listener (wl_surface_frame (surface), &frames, NULL);
  if (stats) { sent = now (); if (!committed) first = sent; }
  committed++;
  wl_surface_attach (surface, buffers[i], 0, 0);
  wl_surface_commit (surface);
  busy[i] = 1;
}
/* --stats: every second, the commits, the frames answered and the milliseconds from a commit to its answer. */
static void report (void) {
  double at = now ();
  if (at - first < 1000 || !committed) return;
  printf ("stats commits %d answered %d over %.0f ms, commit to answer %.2f ms\n", committed, done, at - first, done ? waited / done : 0);
  committed = done = 0; waited = 0; first = at;
}
static void frame (void *data, struct wl_callback *callback, uint32_t time) {
  wl_callback_destroy (callback);
  if (stats) { done++; waited += now () - sent; report (); }
  step ();
}

int main (int argc, char **argv) {
  for (int i = 1; i < argc; i++) {
    if (!strcmp (argv[i], "--scroll")) scroll = 1;
    if (!strcmp (argv[i], "--stats")) stats = 1;
    if (!strcmp (argv[i], "--free")) unpaced = stats = 1;   /* commits whenever a buffer is free, as a game with no vsync */
  }
  open_window ("anim");
  while (!made && wl_display_dispatch (display) >= 0) if (configured) { allocate (); step (); }
  while (running && wl_display_dispatch (display) >= 0) if (unpaced && made) { step (); report (); }
  return 0;
}
