// root.c: the size of the X screen an X program sees, said at each key: it must follow the tab's.
#include <X11/Xlib.h>
#include <stdio.h>
int main (void) {
  Display *d = XOpenDisplay(NULL);
  if (!d) return 1;
  Window w = XCreateSimpleWindow(d, DefaultRootWindow(d), 0, 0, 800, 600, 0, 0, 0xffffff);
  XSelectInput(d, w, KeyPressMask); XMapWindow(d, w);
  puts("ready"); fflush(stdout);
  for (;;) {
    XEvent e; XNextEvent(d, &e);
    if (e.type != KeyPress) continue;
    XWindowAttributes a, m; XGetWindowAttributes(d, DefaultRootWindow(d), &a); XGetWindowAttributes(d, w, &m);
    printf("root=%dx%d window=%dx%d\n", a.width, a.height, m.width, m.height); fflush(stdout);
  }
}
