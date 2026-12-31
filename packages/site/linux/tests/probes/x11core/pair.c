/* pair: an X window of one colour that says which display it is on and every key and press it gets. pair.sh starts it twice in a page. */
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <stdio.h>
#include <stdlib.h>
int main (int argc, char **argv) {
  const char *who = argc > 1 ? argv[1] : "one"; setvbuf (stdout, NULL, _IOLBF, 0);
  Display *d = XOpenDisplay (NULL); if (!d) { printf ("%s: no display\n", who); return 1; }
  Window w = XCreateSimpleWindow (d, DefaultRootWindow (d), 0, 0, 300, 200, 0, 0, argc > 2 ? strtoul (argv[2], 0, 16) : 0x336699);
  XStoreName (d, w, who); XSelectInput (d, w, KeyPressMask | ButtonPressMask | ExposureMask); XMapWindow (d, w); int shown = 0;
  Atom a = XInternAtom (d, "PAIR", False); XChangeProperty (d, DefaultRootWindow (d), a, 31, 8, PropModeAppend, (const unsigned char *) who, 3); XSync (d, False);
  for (XEvent e;;) { XNextEvent (d, &e);
    if (e.type == Expose && !shown++) { Atom t; int f; unsigned long n, more; unsigned char *p = 0; XGetWindowProperty (d, DefaultRootWindow (d), a, 0, 64, False, AnyPropertyType, &t, &f, &n, &more, &p); printf ("%s: shown on %s, the root window was marked by %s\n", who, DisplayString (d), p ? (char *) p : "nobody"); }
    if (e.type == KeyPress) printf ("%s: key %s\n", who, XKeysymToString (XLookupKeysym (&e.xkey, 0)));
    if (e.type == ButtonPress) printf ("%s: press\n", who); }
}
