// What a person does to an X window: its frame, a title bar of the program's own, the row of put away windows.
// Keys on the floating window: i puts it away, f fullscreen, q quits.
#include "x.h"
#include <X11/keysym.h>

int main(void) {
  open_display();
  Window a = make(0, 0, 200, 100, "main"); XMapWindow(d, a); settle_ms(2000);
  Window b = make(100, 100, 300, 200, "floating"); XSetWindowBackground(d, b, 0xdd8800);
  Atom del = A("WM_DELETE_WINDOW"); XSetWMProtocols(d, b, &del, 1);
  XMapWindow(d, b); settle_ms(1000);
  int x, y, w, h; geom(b, &x, &y, &w, &h); printf("# placed %dx%d+%d+%d\n# ready\n", w, h, x, y); fflush(stdout);
  for (;;) {
    XEvent e; XNextEvent(d, &e);
    if (e.type == ButtonPress && e.xbutton.window == b) {
      printf("# press %d,%d button %d\n", e.xbutton.x_root, e.xbutton.y_root, e.xbutton.button);
      if (e.xbutton.y < 30 && e.xbutton.button == 1) { XUngrabPointer(d, CurrentTime); msg(b, "_NET_WM_MOVERESIZE", e.xbutton.x_root, e.xbutton.y_root, 8, 1); }
      if (e.xbutton.y > h - 20 && e.xbutton.x > w - 20) { XUngrabPointer(d, CurrentTime); msg(b, "_NET_WM_MOVERESIZE", e.xbutton.x_root, e.xbutton.y_root, 4, 1); }
    }
    if (e.type == ConfigureNotify && e.xconfigure.window == b) { geom(b, &x, &y, &w, &h); printf("# at %dx%d+%d+%d\n", w, h, x, y); }
    if (e.type == KeyPress) {
      KeySym k = XLookupKeysym(&e.xkey, 0);
      printf("# key %s on %s\n", XKeysymToString(k), e.xkey.window == b ? "floating" : "main");
      if (k == XK_i) XIconifyWindow(d, b, DefaultScreen(d));
      if (k == XK_q) break;
    }
    if (e.type == FocusIn) printf("# focus %s\n", e.xfocus.window == b ? "floating" : "main");
    if (e.type == PropertyNotify && e.xproperty.window == b && e.xproperty.atom == A("WM_STATE")) printf("# state %ld\n", first(b, A("WM_STATE")));
    if (e.type == ClientMessage && (Atom) e.xclient.data.l[0] == del) { printf("# delete\n"); XDestroyWindow(d, b); }
    fflush(stdout);
  }
  printf("# failed 0\n"); XCloseDisplay(d); return 0;
}
