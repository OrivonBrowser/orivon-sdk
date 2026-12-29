/* A still picture: bars, a gradient and a checkerboard over the whole window. --exit ends it once it is on the screen. */
#include "window.h"

static void draw (uint32_t *p, int w, int h) {
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) p[y * w + x] = (uint32_t) (32 + x * 200 / w) << 16 | 40 << 8 | (48 + y * 128 / h);
  for (int i = 0; i < 8; i++) rect (p, w, h, 40 + i * 60, 40, 50, 80, (i & 1 ? 0xff0000 : 0) | (i & 2 ? 0x00ff00 : 0) | (i & 4 ? 0x0000ff : 0));
  for (int y = 0; y < 10; y++) for (int x = 0; x < 10; x++) rect (p, w, h, 40 + x * 12, 180 + y * 12, 12, 12, (x + y) & 1 ? 0xffffff : 0x000000);
  rect (p, w, h, w - 100, h - 100, 60, 60, 0xeebb22);
}

static void done (void *data, struct wl_callback *callback, uint32_t time) { running = 0; printf ("shown\n"); }
static const struct wl_callback_listener done_listener = { done };

int main (int argc, char **argv) {
  int leave = argc > 1 && !strcmp (argv[1], "--exit");
  open_window ("shm");
  if (leave) wl_callback_add_listener (wl_display_sync (display), &done_listener, NULL);
  while (running && wl_display_dispatch (display) >= 0) {}
  return 0;
}
