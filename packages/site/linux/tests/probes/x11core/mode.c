// An old full-screen program: it picks the 640x480 mode (Xwayland emulates it by scaling its window) and draws a frame of
// bars around the edge. The picture must fill the tab, and a press at a corner of the tab arrives in 640x480 terms.
#include "x.h"
#include <X11/extensions/Xrandr.h>

int main(void) {
  open_display();
  XRRScreenResources *r = XRRGetScreenResources(d, root);
  XRRCrtcInfo *c = XRRGetCrtcInfo(d, r, r->crtcs[0]);
  RRMode want = 0;
  for (int i = 0; i < r->nmode; i++) if (r->modes[i].width == 640 && r->modes[i].height == 480) { want = r->modes[i].id; break; }
  ok(want != 0, "mode.640x480-listed", "no such mode");
  Window w = XCreateSimpleWindow(d, root, 0, 0, 640, 480, 0, 0, 0x202020);
  XStoreName(d, w, "mode");
  XSelectInput(d, w, ButtonPressMask | ExposureMask);
  Atom full = A("_NET_WM_STATE_FULLSCREEN");
  XChangeProperty(d, w, A("_NET_WM_STATE"), XA_ATOM, 32, PropModeReplace, (unsigned char *) &full, 1);
  // The order games use: the mode first, then the full-screen window.
  Status s = XRRSetCrtcConfig(d, r, r->crtcs[0], CurrentTime, 0, 0, want, c->rotation, c->outputs, c->noutput);
  ok(s == RRSetConfigSuccess, "mode.set", "status %d", s);
  XMapWindow(d, w); settle_ms(2000);
  XRRScreenResources *r2 = XRRGetScreenResources(d, root); XRRCrtcInfo *c2 = XRRGetCrtcInfo(d, r2, r2->crtcs[0]);
  printf("# the mode reads back as %ux%u (under Weston too it is the screen's)\n", c2->width, c2->height);
  GC gc = XCreateGC(d, w, 0, 0);
  puts("# ready"); fflush(stdout);
  int presses = 0;
  for (int i = 0; i < 1200 && presses < 1; i++) {
    XSetForeground(d, gc, 0xff0000); XFillRectangle(d, w, gc, 0, 0, 640, 20);
    XSetForeground(d, gc, 0x00ff00); XFillRectangle(d, w, gc, 0, 460, 640, 20);
    XSetForeground(d, gc, 0x0000ff); XFillRectangle(d, w, gc, 0, 20, 20, 440);
    XSetForeground(d, gc, 0xffff00); XFillRectangle(d, w, gc, 620, 20, 20, 440);
    XEvent e;
    while (XPending(d)) { XNextEvent(d, &e); if (e.type == ButtonPress) { presses++; printf("# press %d,%d\n", e.xbutton.x, e.xbutton.y); } }
    XSync(d, False); usleep(50000);
  }
  XWindowAttributes a; XGetWindowAttributes(d, w, &a); printf("# window %dx%d\n", a.width, a.height);
  printf("# failed %d\n", failed);
  return failed != 0;
}
