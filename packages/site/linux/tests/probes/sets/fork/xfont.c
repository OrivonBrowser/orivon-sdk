/* Core X fonts: the server's own fonts, by the names an old program asks for. */
#include <X11/Xlib.h>
#include <stdio.h>
#include <unistd.h>
int main (void) {
  Display *d = XOpenDisplay (NULL);
  if (!d) { puts ("no display"); return 1; }
  const char *names[] = { "fixed", "9x15", "-adobe-helvetica-bold-r-normal--24-*-*-*-*-*-iso8859-1", "-adobe-times-medium-r-normal--18-*-*-*-*-*-iso8859-1", "-adobe-courier-medium-r-normal--14-*-*-*-*-*-iso8859-1", "cursor" };
  Window w = XCreateSimpleWindow (d, DefaultRootWindow (d), 0, 0, 500, 240, 0, 0, WhitePixel (d, 0));
  GC gc = XCreateGC (d, w, 0, NULL); XSetForeground (d, gc, BlackPixel (d, 0));
  XSelectInput (d, w, ExposureMask); XMapWindow (d, w);
  XEvent e; do XNextEvent (d, &e); while (e.type != Expose);
  int count = 0; char **all = XListFonts (d, "*", 100000, &count); XFreeFontNames (all);
  printf ("fonts listed %d\n", count);
  for (int i = 0; i < 6; i++) {
    XFontStruct *f = XLoadQueryFont (d, names[i]);
    if (!f) { printf ("font %d missing\n", i); continue; }
    printf ("font %d ascent %d descent %d width %d\n", i, f->ascent, f->descent, XTextWidth (f, "Hello, core fonts", 17));
    XSetFont (d, gc, f->fid);
    XDrawString (d, w, gc, 10, 36 * (i + 1), "Hello, core fonts", 17);
  }
  XFlush (d); puts ("end"); fflush (stdout); sleep (15); return 0;
}
