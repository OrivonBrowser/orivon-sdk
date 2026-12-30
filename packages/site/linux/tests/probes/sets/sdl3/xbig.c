// A window too large for the shared-memory protocol must be refused, not end the X server.
#include <X11/Xlib.h>
#include <stdio.h>
#include <unistd.h>
static int bad; static int on_error (Display *d, XErrorEvent *e) { bad = e->error_code; return 0; }
int main (void) {
  Display *d = XOpenDisplay (NULL); if (!d) { puts ("not ok x.big no-display"); return 1; }
  XSetErrorHandler (on_error);
  Window w = XCreateSimpleWindow (d, DefaultRootWindow (d), 0, 0, 100, 100, 0, 0, 0x00ff00); XSetWindowAttributes at = { .override_redirect = True }; XChangeWindowAttributes (d, w, CWOverrideRedirect, &at); XMapWindow (d, w); XSync (d, False); sleep (2);
  XResizeWindow (d, w, 64536 - 1, 50898 - 1); XSync (d, False); puts ("resized"); fflush (stdout); sleep (3);
  XClearWindow (d, w); XSync (d, False); sleep (2);
  Window root; int x, y; unsigned a, b, bw, depth; int got = XGetGeometry (d, w, &root, &x, &y, &a, &b, &bw, &depth); XSync (d, False);
  printf ("%s x.big server-answers geometry=%ux%u xerror=%d\n", got ? "ok" : "not ok", got ? a : 0, got ? b : 0, bad);
  return 0;
}
