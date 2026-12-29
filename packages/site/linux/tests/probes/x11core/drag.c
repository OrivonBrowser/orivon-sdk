// A drag from one window to another as XDND sources do it: the pointer is followed outside the window it was pressed in, and
// the window under it is found from the root.
#include "x.h"

static Window under(int x, int y) {
  Window child = None, at = root; int cx, cy;
  XTranslateCoordinates(d, root, root, x, y, &cx, &cy, &child);
  return child ? child : at;
}
static Window floating(int x, int y, const char *title, unsigned long colour) {
  Window w = make(x, y, 200, 200, title);
  XSetWindowBackground(d, w, colour);
  XSelectInput(d, w, ButtonPressMask | ButtonReleaseMask | ButtonMotionMask | EnterWindowMask);
  XSizeHints h = { .flags = USPosition | PMinSize | PMaxSize, .x = x, .y = y, .min_width = 200, .min_height = 200, .max_width = 200, .max_height = 200 };
  XSetWMNormalHints(d, w, &h);
  XMapWindow(d, w); settle();
  return w;
}

int main(void) {
  open_display();
  Window m = make(0, 0, 400, 300, "main"); XMapWindow(d, m); settle();
  Window a = floating(100, 100, "from", 0xcc2222), b = floating(400, 100, "to", 0x22aa22);
  puts("# s1"); fflush(stdout);
  XEvent e; int pressed = 0, released = 0, grab = -1; Window over = None; int rx = 0, ry = 0;
  for (int i = 0; i < 1200 && !released; i++) {
    while (XPending(d)) {
      XNextEvent(d, &e);
      if (e.type == ButtonPress && e.xbutton.window == a) {
        pressed = 1;
        grab = XGrabPointer(d, a, False, ButtonReleaseMask | ButtonMotionMask, GrabModeAsync, GrabModeAsync, None, None, e.xbutton.time);
      } else if (e.type == MotionNotify && pressed) { rx = e.xmotion.x_root; ry = e.xmotion.y_root; over = under(rx, ry); }
      else if (e.type == ButtonRelease && pressed) { released = 1; rx = e.xbutton.x_root; ry = e.xbutton.y_root; over = under(rx, ry); }
    }
    usleep(50000);
  }
  ok(pressed && grab == GrabSuccess, "drag.grab", "pressed %d, grab %d", pressed, grab);
  ok(released, "drag.release-outside-the-window", "no release");
  ok(rx == 500 && ry == 200, "drag.root-coordinates", "%d %d, not 500 200", rx, ry);
  ok(over == b, "drag.window-under-pointer", "%s", over == a ? "the source" : over == m ? "the main window" : "none");
  XUngrabPointer(d, CurrentTime); XSync(d, False);
  printf("# failed %d\n", failed);
  return failed != 0;
}
