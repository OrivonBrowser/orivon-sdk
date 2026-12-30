#include <X11/Xlib.h>
#include <stdio.h>
#include <unistd.h>
int main(void) {
  Display *d = XOpenDisplay(NULL);
  if (!d) { puts("not ok x11.open no display"); return 1; }
  Window w = XCreateSimpleWindow(d, DefaultRootWindow(d), 20, 20, 300, 120, 0, 0, 0xffffff);
  XStoreName(d, w, "x probe");
  XMapWindow(d, w);
  XFontStruct *f = XLoadQueryFont(d, "-adobe-helvetica-medium-r-normal--18-*-*-*-*-*-iso8859-1");
  GC gc = XCreateGC(d, w, 0, NULL);
  if (f) XSetFont(d, gc, f->fid);
  sleep(1);
  XDrawString(d, w, gc, 20, 60, "core font over two runtimes", 27);
  XSync(d, False);
  printf("%s x11.font helvetica %s\n", f ? "ok" : "not ok", f ? "loaded" : "missing");
  fflush(stdout);
  sleep(6);
  XCloseDisplay(d);
  return 0;
}
