// States, kinds of window, hints, focus models and closing.
#include "x.h"

static void hints(Window w, int input, long flags_extra) {
  XWMHints h; memset(&h, 0, sizeof h); h.flags = InputHint | flags_extra; h.input = input; XSetWMHints(d, w, &h);
}
static void normal(Window w, int minw, int minh, int maxw, int maxh) {
  XSizeHints s; memset(&s, 0, sizeof s);
  if (minw) { s.flags |= PMinSize; s.min_width = minw; s.min_height = minh; }
  if (maxw) { s.flags |= PMaxSize; s.max_width = maxw; s.max_height = maxh; }
  XSetWMNormalHints(d, w, &s);
}
static int isState(Window w, const char *s) { return has(w, A("_NET_WM_STATE"), A(s)); }
static long wmstate(Window w) { return first(w, A("WM_STATE")); }
static Atom protos(Window w, int del, int take) {
  Atom list[2]; int n = 0;
  if (del) list[n++] = A("WM_DELETE_WINDOW");
  if (take) list[n++] = A("WM_TAKE_FOCUS");
  XSetWMProtocols(d, w, list, n); return n;
}
static int gotProtocol(Window w, const char *name) {
  XEvent e; int got = 0; XSync(d, False);
  while (XCheckTypedWindowEvent(d, w, ClientMessage, &e)) if (e.xclient.message_type == A("WM_PROTOCOLS") && (Atom) e.xclient.data.l[0] == A(name)) got = 1;
  return got;
}

int main(void) {
  open_display();
  int sw = DisplayWidth(d, DefaultScreen(d)), sh = DisplayHeight(d, DefaultScreen(d));
  int x, y, w, h; long v[64]; int n;

  /* A first window that says it cannot be larger than 400x300 must not be stretched. */
  Window small = make(0, 0, 320, 240, "capped"); normal(small, 0, 0, 400, 300);
  XMapWindow(d, small); settle_ms(2500);
  geom(small, &x, &y, &w, &h);
  ok(w <= 400 && h <= 300, "icccm.max-size-not-filled", "%dx%d", w, h);
  drop(small);

  Window a = make(0, 0, 200, 100, "main"); XMapWindow(d, a); settle_ms(1500);
  Window b = make(40, 60, 300, 200, "b"); XMapWindow(d, b); settle_ms(1200);
  int bx, by; geom(b, &bx, &by, &w, &h);

  msg(b, "_NET_WM_STATE", 1, A("_NET_WM_STATE_FULLSCREEN"), 0, 1); settle();
  geom(b, &x, &y, &w, &h);
  ok(w == sw && h == sh && x == 0 && y == 0 && isState(b, "_NET_WM_STATE_FULLSCREEN"), "ewmh.fullscreen-add", "%dx%d+%d+%d", w, h, x, y);
  ok(words(b, A("_NET_FRAME_EXTENTS"), v, 4) == 4 && v[2] == 0, "ewmh.fullscreen-no-frame", "top %ld", v[2]);
  msg(b, "_NET_WM_STATE", 0, A("_NET_WM_STATE_FULLSCREEN"), 0, 1); settle();
  geom(b, &x, &y, &w, &h);
  ok(w == 300 && h == 200 && x == bx && y == by && !isState(b, "_NET_WM_STATE_FULLSCREEN"), "ewmh.fullscreen-remove", "%dx%d+%d+%d was +%d+%d", w, h, x, y, bx, by);
  msg(b, "_NET_WM_STATE", 2, A("_NET_WM_STATE_MAXIMIZED_VERT"), A("_NET_WM_STATE_MAXIMIZED_HORZ"), 1); settle();
  geom(b, &x, &y, &w, &h);
  ok(w == sw && h == sh - 30 && y == 30, "ewmh.maximize-toggle", "%dx%d+%d+%d", w, h, x, y);
  ok(words(b, A("_NET_FRAME_EXTENTS"), v, 4) == 4 && v[2] == 30, "wm.maximized-keeps-frame", "top %ld", v[2]);
  msg(b, "_NET_WM_STATE", 2, A("_NET_WM_STATE_MAXIMIZED_VERT"), A("_NET_WM_STATE_MAXIMIZED_HORZ"), 1); settle();
  geom(b, &x, &y, &w, &h);
  ok(w == 300 && h == 200, "ewmh.maximize-toggle-back", "%dx%d", w, h);

  msg(b, "_NET_WM_STATE", 1, A("_NET_WM_STATE_MODAL"), 0, 1); settle();
  ok(isState(b, "_NET_WM_STATE_MODAL"), "ewmh.state-modal-add", "not stated");
  msg(b, "_NET_WM_STATE", 0, A("_NET_WM_STATE_MODAL"), 0, 1); settle();
  ok(!isState(b, "_NET_WM_STATE_MODAL"), "ewmh.state-modal-remove", "kept");

  msg(b, "_NET_REQUEST_FRAME_EXTENTS", 0, 0, 0, 0); settle();
  Window pre = make(5, 5, 100, 80, "pre");
  msg(pre, "_NET_REQUEST_FRAME_EXTENTS", 0, 0, 0, 0); settle();
  ok(words(pre, A("_NET_FRAME_EXTENTS"), v, 4) == 4 && v[2] == 30, "ewmh.request-frame-extents", "top %ld", v[2]);
  XDestroyWindow(d, pre);

  /* A state set before the map is taken. */
  Window f = make(5, 5, 100, 80, "born fullscreen");
  Atom full = A("_NET_WM_STATE_FULLSCREEN"); set_atoms(f, "_NET_WM_STATE", 1, &full);
  XMapWindow(d, f); settle_ms(1200);
  geom(f, &x, &y, &w, &h);
  ok(w == sw && h == sh, "ewmh.fullscreen-before-map", "%dx%d", w, h);
  drop(f);

  /* Dialog over the middle of its parent, with a frame. */
  Window dlg = make(0, 0, 200, 100, "dialog"); set_type(dlg, "_NET_WM_WINDOW_TYPE_DIALOG"); XSetTransientForHint(d, dlg, b);
  int px, py, pw, ph; geom(b, &px, &py, &pw, &ph);
  XMapWindow(d, dlg); settle_ms(1200);
  geom(dlg, &x, &y, &w, &h);
  ok(w == 200 && h == 100 && abs(x - (px + (pw - 200) / 2)) <= 1 && abs(y - (py + (ph - 100) / 2)) <= 1, "wm.dialog-centred", "%dx%d+%d+%d parent %dx%d+%d+%d", w, h, x, y, pw, ph, px, py);
  ok(focused() == dlg, "wm.dialog-focus", "%lx", focused());
  ok(words(dlg, A("_NET_FRAME_EXTENTS"), v, 4) == 4 && v[2] == 30, "wm.dialog-frame", "top %ld", v[2]);
  drop(dlg);
  ok(focused() == b, "wm.focus-back-to-parent", "%lx not %lx", focused(), b);

  /* Menus and tooltips: no frame, no focus, where the program puts them. */
  Window m = make(150, 120, 90, 60, "menu"); set_type(m, "_NET_WM_WINDOW_TYPE_POPUP_MENU");
  XMapWindow(d, m); settle();
  geom(m, &x, &y, &w, &h);
  ok(x == 150 && y == 120 && focused() == b, "wm.menu-type", "+%d+%d focus %lx", x, y, focused());
  drop(m);
  XSetWindowAttributes at; at.override_redirect = True;
  Window o = XCreateWindow(d, root, sw - 30, sh - 20, 100, 80, 0, CopyFromParent, InputOutput, CopyFromParent, CWOverrideRedirect, &at);
  XMapWindow(d, o); settle();
  geom(o, &x, &y, &w, &h);
  ok(x == sw - 30 && y == sh - 20 && w == 100 && focused() == b, "wm.override-redirect-at-edge", "%dx%d+%d+%d focus %lx", w, h, x, y, focused());
  n = words(root, A("_NET_CLIENT_LIST"), v, 64);
  int listed = 0; for (int i = 0; i < n; i++) listed |= v[i] == (long) o;
  ok(!listed, "ewmh.override-unlisted", "listed");
  drop(o);

  /* Position the program chose is kept, on the screen. */
  Window pos = make(200, 150, 100, 80, "placed");
  XSizeHints s; memset(&s, 0, sizeof s); s.flags = USPosition; XSetWMNormalHints(d, pos, &s);
  XMapWindow(d, pos); settle();
  geom(pos, &x, &y, &w, &h);
  ok(x == 200 && y == 150, "icccm.user-position", "+%d+%d", x, y);
  drop(pos);

  /* Focus models of ICCCM 4.1.7. */
  Window noinput = make(10, 40, 100, 80, "no input"); hints(noinput, False, 0);
  XSetInputFocus(d, b, RevertToPointerRoot, CurrentTime); settle();
  XMapWindow(d, noinput); settle_ms(1200);
  ok(focused() != noinput, "icccm.input-false-no-focus", "got the focus");
  drop(noinput);
  Window ga = make(10, 40, 100, 80, "globally active"); hints(ga, False, 0); protos(ga, 1, 1);
  XMapWindow(d, ga); settle_ms(1200);
  ok(focused() != ga, "icccm.globally-active-not-set", "the manager set the focus");
  ok(gotProtocol(ga, "WM_TAKE_FOCUS"), "icccm.take-focus-message", "none");
  drop(ga);
  Window la = make(10, 40, 100, 80, "locally active"); hints(la, True, 0); protos(la, 1, 1);
  XMapWindow(d, la); settle_ms(1200);
  XEvent e; int stamped = 0; XSync(d, False);
  while (XCheckTypedWindowEvent(d, la, ClientMessage, &e)) if ((Atom) e.xclient.data.l[0] == A("WM_TAKE_FOCUS")) stamped = e.xclient.data.l[1] != CurrentTime ? 1 : -1;
  ok(stamped != 0 && focused() == la, "icccm.locally-active", "message %d focus %lx", stamped, focused());

  /* Closing: asked where the program says it can be. */
  msg(la, "_NET_CLOSE_WINDOW", CurrentTime, 2, 0, 0); settle();
  ok(gotProtocol(la, "WM_DELETE_WINDOW"), "icccm.delete-window", "no message");
  drop(la);
  Display *other = XOpenDisplay(0);
  Window k = XCreateSimpleWindow(other, DefaultRootWindow(other), 0, 0, 100, 100, 0, 0, 0);
  XMapWindow(other, k); XSync(other, False); settle_ms(1200);
  msg(k, "_NET_CLOSE_WINDOW", CurrentTime, 2, 0, 0); settle_ms(1200);
  XWindowAttributes wa; badError = 0; XGetWindowAttributes(d, k, &wa); XSync(d, False);
  ok(badError == BadWindow || badError == BadDrawable, "icccm.close-kills-without-protocol", "error %d", badError);

  /* Iconify, and back. */
  XIconifyWindow(d, b, DefaultScreen(d)); settle_ms(1200);
  ok(wmstate(b) == 3, "icccm.iconify", "WM_STATE %ld", wmstate(b));
  ok(isState(b, "_NET_WM_STATE_HIDDEN"), "ewmh.state-hidden", "not stated");
  ok(focused() != b, "wm.iconified-loses-focus", "still focused");
  msg(b, "_NET_ACTIVE_WINDOW", 2, CurrentTime, 0, 0); settle_ms(1200);
  ok(wmstate(b) == 1 && !isState(b, "_NET_WM_STATE_HIDDEN") && focused() == b, "ewmh.activate-restores", "WM_STATE %ld focus %lx", wmstate(b), focused());
  XIconifyWindow(d, b, DefaultScreen(d)); settle_ms(1200);
  XMapWindow(d, b); settle_ms(1200);
  ok(wmstate(b) == 1 && focused() == b, "icccm.map-deiconifies", "WM_STATE %ld focus %lx", wmstate(b), focused());
  Window born = make(10, 40, 100, 80, "born iconic"); hints(born, True, StateHint);
  XWMHints *wh = XGetWMHints(d, born); wh->initial_state = IconicState; XSetWMHints(d, born, wh);
  XMapWindow(d, born); settle_ms(1200);
  ok(wmstate(born) == 3, "icccm.initial-state-iconic", "WM_STATE %ld", wmstate(born));
  drop(born);

  /* Fifty windows. */
  Window many[50];
  for (int i = 0; i < 50; i++) { many[i] = make(0, 0, 60, 40, "n"); XMapWindow(d, many[i]); }
  settle_ms(6000);
  n = words(root, A("_NET_CLIENT_LIST"), v, 64);
  ok(n == 52, "wm.fifty-windows", "listed %d", n);
  for (int i = 0; i < 50; i++) XDestroyWindow(d, many[i]);
  settle_ms(4000);
  n = words(root, A("_NET_CLIENT_LIST"), v, 64);
  ok(n == 2, "wm.fifty-gone", "listed %d", n);
  printf("# failed %d\n", failed);
  return 0;
}
