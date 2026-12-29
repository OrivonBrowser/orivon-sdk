// wheel.c: how many clicks of buttons 4 to 7 a turn of the wheel gives an X program.
#include <X11/Xlib.h>
#include <stdio.h>
int main (void) {
  Display *d = XOpenDisplay(NULL);
  if (!d) return 1;
  Window w = XCreateSimpleWindow(d, DefaultRootWindow(d), 0, 0, 800, 600, 0, 0, 0xffffff);
  XSelectInput(d, w, ButtonPressMask | KeyPressMask);
  XMapWindow(d, w);
  puts("ready"); fflush(stdout);
  int n[8] = { 0 };
  for (;;) {
    XEvent e; XNextEvent(d, &e);
    if (e.type == ButtonPress && e.xbutton.button < 8) n[e.xbutton.button]++;
    if (e.type == KeyPress) {
      printf("up=%d down=%d left=%d right=%d\n", n[4], n[5], n[6], n[7]); fflush(stdout);
      for (int i = 0; i < 8; i++) n[i] = 0;
    }
  }
}
