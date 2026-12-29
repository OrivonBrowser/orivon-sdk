// What is seen: the cursors a program sets, and a shaped window over another, its hole showing and taking the press of the
// window beneath.
#include "x.h"
#include <X11/cursorfont.h>
#include <X11/extensions/shape.h>
#include <X11/extensions/Xfixes.h>

static Window part(Window m, int x, unsigned long colour, Cursor c) {
  Window w = XCreateSimpleWindow(d, m, x, 0, 100, 100, 0, 0, colour);
  XDefineCursor(d, w, c);
  XMapWindow(d, w);
  return w;
}
static Cursor bitmap(void) {
  static char bits[32];
  memset(bits, 0xff, sizeof bits);
  Pixmap p = XCreateBitmapFromData(d, root, bits, 16, 16);
  XColor red = { .red = 0xffff }, green = { .green = 0xffff };
  return XCreatePixmapCursor(d, p, p, &red, &green, 3, 5);
}

int main(void) {
  open_display();
  Window m = make(0, 0, 400, 300, "main"); XMapWindow(d, m); settle();
  part(m, 0, 0xffffff, XCreateFontCursor(d, XC_watch));
  part(m, 100, 0xcccccc, bitmap());
  part(m, 200, 0x999999, None);
  Window s = make(200, 200, 200, 200, "shaped");
  XSetWindowBackground(d, s, 0x22aa22);
  XSizeHints h = { .flags = USPosition | PMinSize | PMaxSize, .x = 200, .y = 200, .min_width = 200, .min_height = 200, .max_width = 200, .max_height = 200 };
  XSetWMNormalHints(d, s, &h);
  long bare[5] = { 2, 0, 0, 0, 0 };
  XChangeProperty(d, s, A("_MOTIF_WM_HINTS"), A("_MOTIF_WM_HINTS"), 32, PropModeReplace, (unsigned char *) bare, 5);
  XRectangle frame[4] = { { 0, 0, 200, 50 }, { 0, 150, 200, 50 }, { 0, 50, 50, 100 }, { 150, 50, 50, 100 } };
  XShapeCombineRectangles(d, s, ShapeBounding, 0, 0, frame, 4, ShapeSet, Unsorted);
  XMapWindow(d, s); settle_ms(1500);
  int sx, sy, sw, sh; geom(s, &sx, &sy, &sw, &sh);
  ok(sx == 200 && sy == 200, "shape.bare-window-placed", "at %d %d", sx, sy);
  puts("# s1"); fflush(stdout);
  XEvent e; char got = '-';
  for (int i = 0; i < 1200 && got == '-'; i++) {
    XSync(d, False);
    if (XCheckTypedEvent(d, ButtonPress, &e)) got = e.xbutton.window == s ? 's' : e.xbutton.window == m ? 'm' : '?';
    else usleep(50000);
  }
  ok(got == 'm', "shape.press-in-hole-goes-beneath", "the press went to %c", got);
  puts("# s2"); fflush(stdout); sleep(12);
  XFixesHideCursor(d, root); XSync(d, False);
  puts("# s3"); fflush(stdout); sleep(8);
  printf("# failed %d\n", failed);
  return failed != 0;
}
