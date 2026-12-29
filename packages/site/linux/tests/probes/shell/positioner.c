// One popup for every anchor, gravity and constraint adjustment at nine places of the parent: the rectangle each is told.
// The parent fills the output at 0,0 on both sides (weston's kiosk shell, the display's first window). With "big" the
// popup is larger than the output, with "offset" it has an offset.
#include "common.h"

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); alarm (90);
  int big = argc > 1 && !strcmp (argv[1], "big"), off = argc > 1 && !strcmp (argv[1], "offset");
  Conn *c = open_conn (); Win *par = toplevel (c); xdg_toplevel_set_fullscreen (par->t, NULL); wl_surface_commit (par->s); settle (c);
  int W = par->w, H = par->h; attach (par, W, H, 0x224466); settle (c);
  /* A tab may be given its size after the program started: waited out, five quiet seconds. */
  for (int quiet = 0; quiet < 50; quiet++) {
    usleep (100000); settle (c);
    if (par->w != W || par->h != H) { W = par->w; H = par->h; attach (par, W, H, 0x224466); settle (c); quiet = 0; }
  }
  printf ("parent %dx%d\n", W, H);
  static const int sets[] = { 0, 1, 2, 4, 8, 16, 32, 5, 10, 17, 34, 63 };
  for (int place = 0; place < 9; place++) {
    int ax = (place % 3 == 0) ? 3 : (place % 3 == 1) ? W / 2 - 10 : W - 23, ay = (place / 3 == 0) ? 3 : (place / 3 == 1) ? H / 2 - 5 : H - 13;
    for (int anchor = 0; anchor < 9; anchor++) for (int gravity = 0; gravity < 9; gravity++) {
      printf ("p%d a%d g%d", place, anchor, gravity);
      for (unsigned s = 0; s < sizeof sets / sizeof *sets; s++) {
        struct xdg_positioner *p = positioner (c, big ? W + 100 : 101, big ? H + 60 : 81, ax, ay, 20, 10);
        xdg_positioner_set_anchor (p, anchor); xdg_positioner_set_gravity (p, gravity); xdg_positioner_set_constraint_adjustment (p, sets[s]);
        if (off) xdg_positioner_set_offset (p, -37, 29);
        Win *m = popup_of (c, par, p); xdg_positioner_destroy (p); wl_surface_commit (m->s); rt (c);
        printf (" %d,%d,%d,%d", m->px, m->py, m->pw, m->ph);
        destroy_popup (m);
      }
      printf ("\n");
    }
  }
  settle (c); printf ("parent at the end %dx%d, %d configures\n", par->w, par->h, par->toplevel_configures);
  printf ("done, %d error\n", wl_display_get_error (c->display));
  return 0;
}
