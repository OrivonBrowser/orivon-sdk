/* limit-wl: Wayland connections of one program, up to the one that is refused. */
#include "limit.h"
#include <wayland-client.h>
static int fill (void) {
  struct wl_display *d[80]; int n = 0;
  while (n < 80) { struct wl_display *one = wl_display_connect (NULL); if (!one) break; if (wl_display_roundtrip (one) < 0) { wl_display_disconnect (one); break; } d[n++] = one; }
  for (int i = 0; i < n; i++) { wl_display_roundtrip (d[i]); wl_display_disconnect (d[i]); }
  return n;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  int a = fill (); struct wl_display *w = wl_display_connect (NULL); if (w) { wl_display_roundtrip (w); wl_display_disconnect (w); }
  int b = fill ();
  judge ("H002", "Wayland connections", a, b, 64, 64);
  return 0;
}
