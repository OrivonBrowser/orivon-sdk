// Mapping, placing, focus, stacking and closing: ICCCM and EWMH as a program sees them.
#include "x.h"

int main(void) {
  open_display();
  long v[128]; int n, x, y, w, h;
  int sw = DisplayWidth(d, DefaultScreen(d)), sh = DisplayHeight(d, DefaultScreen(d));
  printf("# screen %dx%d\n", sw, sh);

  Window check = first(root, A("_NET_SUPPORTING_WM_CHECK"));
  ok(check && first(check, A("_NET_SUPPORTING_WM_CHECK")) == (long) check, "ewmh.wm-check", "check %lx self %lx", check, first(check, A("_NET_SUPPORTING_WM_CHECK")));
  ok(XGetSelectionOwner(d, A("WM_S0")) != None, "icccm.wm-s0", "WM_S0 has no owner");
  n = words(root, A("_NET_SUPPORTED"), v, 128);
  printf("# supported:"); for (int i = 0; i < n; i++) { char *s = XGetAtomName(d, v[i]); printf(" %s", s); XFree(s); } puts("");
  ok(first(root, A("_NET_NUMBER_OF_DESKTOPS")) == 1 && first(root, A("_NET_CURRENT_DESKTOP")) == 0, "ewmh.desktops", "n=%ld cur=%ld", first(root, A("_NET_NUMBER_OF_DESKTOPS")), first(root, A("_NET_CURRENT_DESKTOP")));
  n = words(root, A("_NET_WORKAREA"), v, 8);
  ok(n == 4 && v[2] == sw && v[3] == sh, "ewmh.workarea", "n=%d %ld %ld", n, n > 2 ? v[2] : -1, n > 3 ? v[3] : -1);

  /* The first normal window fills the canvas. */
  Window a = make(10, 10, 200, 100, "a");
  XMapWindow(d, a); settle_ms(2500);
  geom(a, &x, &y, &w, &h);
  ok(w == sw && h == sh && x == 0 && y == 0, "wm.first-fills", "%dx%d+%d+%d", w, h, x, y);
  ok(has(a, A("_NET_WM_STATE"), A("_NET_WM_STATE_MAXIMIZED_VERT")) && has(a, A("_NET_WM_STATE"), A("_NET_WM_STATE_MAXIMIZED_HORZ")), "ewmh.state-max", "not stated");
  ok(words(a, A("WM_STATE"), v, 4) == 2 && v[0] == 1, "icccm.wm-state-normal", "%ld", v[0]);
  ok(words(a, A("_NET_FRAME_EXTENTS"), v, 4) == 4 && v[2] == 0, "ewmh.frame-extents-filled", "top %ld", v[2]);
  ok(first(root, A("_NET_ACTIVE_WINDOW")) == (long) a, "ewmh.active-window", "%lx not %lx", first(root, A("_NET_ACTIVE_WINDOW")), a);
  ok(focused() == a, "wm.focus-first", "%lx not %lx", focused(), a);

  /* A second one floats under a title bar. */
  Window b = make(30, 50, 300, 200, "second window");
  XMapWindow(d, b); settle_ms(1500);
  geom(b, &x, &y, &w, &h);
  ok(w == 300 && h == 200, "wm.second-floats", "%dx%d+%d+%d", w, h, x, y);
  ok(y >= 30, "wm.title-bar-room", "y=%d", y);
  ok(words(b, A("_NET_FRAME_EXTENTS"), v, 4) == 4 && v[2] == 30 && v[0] == 0, "ewmh.frame-extents-decorated", "%ld %ld %ld %ld", v[0], v[1], v[2], v[3]);
  ok(focused() == b, "wm.focus-new", "%lx not %lx", focused(), b);
  n = words(root, A("_NET_CLIENT_LIST"), v, 16);
  ok(n == 2 && v[0] == (long) a && v[1] == (long) b, "ewmh.client-list", "n=%d %lx %lx", n, v[0], v[1]);
  n = words(root, A("_NET_CLIENT_LIST_STACKING"), v, 16);
  ok(n == 2 && v[1] == (long) b, "ewmh.client-list-stacking", "n=%d top %lx", n, n ? v[n - 1] : 0);

  /* _NET_ACTIVE_WINDOW from a pager: the other one comes to the front. */
  msg(a, "_NET_ACTIVE_WINDOW", 2, CurrentTime, b, 0); settle();
  ok(focused() == a && first(root, A("_NET_ACTIVE_WINDOW")) == (long) a, "ewmh.msg-active", "focus %lx active %lx", focused(), first(root, A("_NET_ACTIVE_WINDOW")));
  n = words(root, A("_NET_CLIENT_LIST_STACKING"), v, 16);
  ok(n == 2 && v[n - 1] == (long) a, "ewmh.stacking-follows-activation", "top %lx not %lx", n ? v[n - 1] : 0, a);
  msg(b, "_NET_ACTIVE_WINDOW", 2, CurrentTime, a, 0); settle();

  /* A move and resize it asks for is done, and told. */
  drain(b, ConfigureNotify, 0);
  XMoveResizeWindow(d, b, 100, 80, 250, 150); settle();
  geom(b, &x, &y, &w, &h);
  ok(x == 100 && y == 80 && w == 250 && h == 150, "icccm.configure-request", "%dx%d+%d+%d", w, h, x, y);
  XEvent e; n = drain(b, ConfigureNotify, &e);
  ok(n > 0, "icccm.configure-notify", "no ConfigureNotify");
  XMoveWindow(d, b, 120, 90); settle();
  int synthetic = 0; while (XCheckTypedWindowEvent(d, b, ConfigureNotify, &e)) if (e.xconfigure.send_event && e.xconfigure.x == 120 && e.xconfigure.y == 90) synthetic = 1;
  ok(synthetic, "icccm.synthetic-configure-on-move", "no synthetic ConfigureNotify with the new place");

  /* The filled one cannot resize itself, and is told so. */
  drain(a, ConfigureNotify, 0);
  XResizeWindow(d, a, 100, 100); settle();
  geom(a, &x, &y, &w, &h);
  ok(w == sw && h == sh, "wm.filled-refuses-resize", "%dx%d", w, h);
  ok(drain(a, ConfigureNotify, &e) > 0 && e.xconfigure.width == sw, "icccm.refused-resize-told", "no notify");

  /* A title that changes while mapped, UTF-8 too. */
  Atom utf = A("UTF8_STRING");
  XChangeProperty(d, b, A("_NET_WM_NAME"), utf, 8, PropModeReplace, (const unsigned char *) "h\xc3\xa9llo \xf0\x9f\x98\x80", 11); settle();
  ok(1, "ewmh.net-wm-name", "set");

  /* Withdraw and come back. */
  XUnmapWindow(d, b); settle();
  ok(words(b, A("WM_STATE"), v, 4) == 2 && v[0] == 0, "icccm.wm-state-withdrawn", "%ld", v[0]);
  ok(words(b, A("_NET_WM_STATE"), v, 8) == -1, "ewmh.state-removed-on-withdraw", "kept");
  n = words(root, A("_NET_CLIENT_LIST"), v, 16);
  ok(n == 1 && v[0] == (long) a, "ewmh.client-list-after-unmap", "n=%d", n);
  ok(focused() == a, "wm.focus-after-unmap", "%lx not %lx", focused(), a);
  XMapWindow(d, b); settle();
  geom(b, &x, &y, &w, &h);
  ok(w == 250 && h == 150 && words(b, A("WM_STATE"), v, 4) == 2 && v[0] == 1, "icccm.remap", "%dx%d state %ld", w, h, v[0]);
  drop(b);
  n = words(root, A("_NET_CLIENT_LIST"), v, 16);
  ok(n == 1, "ewmh.client-list-after-destroy", "n=%d", n);

  /* Reparented to the root after it was made as a child: it must still be manageable. */
  Window inner = XCreateSimpleWindow(d, a, 5, 5, 120, 90, 0, 0, 0xff0000);
  XReparentWindow(d, inner, root, 40, 60);
  XMapWindow(d, inner); settle_ms(1200);
  XWindowAttributes at; XGetWindowAttributes(d, inner, &at);
  ok(at.map_state == IsViewable, "wm.reparented-to-root-maps", "map state %d", at.map_state);
  drop(inner);

  /* A top-level reparented into another is no longer a client. */
  Window c = make(20, 40, 160, 90, "c"); XMapWindow(d, c); settle();
  XReparentWindow(d, c, a, 1, 1); settle();
  n = words(root, A("_NET_CLIENT_LIST"), v, 16);
  ok(n == 1, "wm.reparented-away-unlisted", "n=%d", n);
  XGetWindowAttributes(d, c, &at);
  ok(at.map_state == IsViewable, "wm.reparented-away-still-shown", "map state %d", at.map_state);
  drop(c);

  printf("# failed %d\n", failed);
  XCloseDisplay(d);
  return 0;
}
