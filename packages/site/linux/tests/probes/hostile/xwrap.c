/* xwrap: a window whose pixels, four bytes each, are more than 32 bits count: 32768x32769 wraps to 128 KiB. The X server
   refuses it (BadAlloc, or no picture) and every program of it goes on. */
#include <X11/Xlib.h>
#include <stdio.h>
#include <unistd.h>

static int errors;
static int refused (Display *d, XErrorEvent *e) { (void) d; (void) e; errors++; return 0; }

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  Display *d = XOpenDisplay (NULL);
  if (!d) { printf ("not ok H036 no display\n"); return 1; }
  XSetErrorHandler (refused);
  Window root = DefaultRootWindow (d);
  Window good = XCreateSimpleWindow (d, root, 0, 0, 300, 200, 0, 0, 0x30a030);
  XMapWindow (d, good);
  Window huge = XCreateSimpleWindow (d, root, 0, 0, 32768, 32769, 0, 0, 0xa03030);
  XMapWindow (d, huge);
  for (int i = 0; i < 10; i++) { XSync (d, False); usleep (200000); }
  XWindowAttributes a;
  int alive = XGetWindowAttributes (d, good, &a);
  XDestroyWindow (d, huge);
  XResizeWindow (d, good, 320, 240);
  XSync (d, False);
  printf (alive ? "ok H036 the server went on, %d errors\n" : "not ok H036 the first window is gone, %d errors\n", errors);
  return 0;
}
