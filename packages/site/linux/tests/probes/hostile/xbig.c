/* xbig: windows up to the largest X allows, mapped one after the other; the server must outlive each. */
#include <X11/Xlib.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
static int ignore (Display *d, XErrorEvent *e) { printf ("xbig: X error %d\n", e->error_code); return 0; }
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  Display *d = XOpenDisplay (NULL);
  XSetErrorHandler (ignore);
  Window root = DefaultRootWindow (d);
  int sizes[][2] = { { 3000, 3000 }, { 16000, 100 }, { 30000, 30000 }, { 65535, 65535 } };
  for (int i = 0; i < 4; i++) {
    Window w = XCreateSimpleWindow (d, root, 0, 0, sizes[i][0], sizes[i][1], 0, 0, 0x30a030);
    XMapWindow (d, w); XSync (d, False); sleep (1); XSync (d, False);
    printf ("xbig: %dx%d survived\n", sizes[i][0], sizes[i][1]);
    XDestroyWindow (d, w); XSync (d, False);
  }
  Window end = XCreateSimpleWindow (d, root, 0, 0, 400, 300, 0, 0, 0x30a030);
  XMapWindow (d, end); XSync (d, False); printf ("xbig: done\n");
  for (;;) pause ();
}
