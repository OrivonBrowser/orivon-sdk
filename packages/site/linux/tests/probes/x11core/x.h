// What the X probes share: one connection, waiting for the window manager, and one line a check.
#include <X11/Xlib.h>
#include <X11/Xatom.h>
#include <X11/Xutil.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static Display *d;
static Window root;
static int failed;

static void ok(int good, const char *id, const char *fmt, ...) __attribute__((format(printf, 3, 4)));
#include <stdarg.h>
static void ok(int good, const char *id, const char *fmt, ...) {
  char seen[400]; va_list ap; va_start(ap, fmt); vsnprintf(seen, sizeof seen, fmt, ap); va_end(ap);
  if (good) printf("ok %s\n", id); else { printf("not ok %s %s\n", id, seen); failed++; }
  fflush(stdout);
}
// The window manager answers in its own time: a round trip, then a pause.
static void settle_ms(int ms) { XSync(d, False); usleep(ms * 1000); XSync(d, False); }
static void settle(void) { settle_ms(700); }
static Atom A(const char *name) { return XInternAtom(d, name, False); }

static int badError;
static int onError(Display *dp, XErrorEvent *e) { (void) dp; badError = e->error_code; return 0; }

static void open_display(void) {
  d = XOpenDisplay(0);
  if (!d) { puts("not ok open no display"); exit(1); }
  root = DefaultRootWindow(d);
  XSetErrorHandler(onError);
}

/* A property as longs (format 32). Returns the count, -1 when there is none. */
static int words(Window w, Atom name, long *out, int max) {
  Atom type; int format; unsigned long n, after; unsigned char *data = 0;
  if (XGetWindowProperty(d, w, name, 0, max, False, AnyPropertyType, &type, &format, &n, &after, &data) != Success || type == None) return -1;
  for (unsigned long i = 0; i < n && i < (unsigned) max; i++) out[i] = format == 32 ? ((long *) data)[i] : 0;
  XFree(data); return (int) n;
}
static int has(Window w, Atom name, long value) {
  long v[64]; int n = words(w, name, v, 64);
  for (int i = 0; i < n && i < 64; i++) if (v[i] == value) return 1;
  return 0;
}
static long first(Window w, Atom name) { long v[8]; return words(w, name, v, 8) > 0 ? v[0] : -1; }

static void msg(Window w, const char *type, long a, long b, long c, long e) {
  XEvent ev; memset(&ev, 0, sizeof ev);
  ev.xclient.type = ClientMessage; ev.xclient.window = w; ev.xclient.message_type = A(type); ev.xclient.format = 32;
  ev.xclient.data.l[0] = a; ev.xclient.data.l[1] = b; ev.xclient.data.l[2] = c; ev.xclient.data.l[3] = e;
  XSendEvent(d, root, False, SubstructureRedirectMask | SubstructureNotifyMask, &ev);
}

static Window make(int x, int y, int w, int h, const char *title) {
  Window win = XCreateSimpleWindow(d, root, x, y, w, h, 0, 0, 0x336699);
  XStoreName(d, win, title);
  XSelectInput(d, win, ExposureMask | StructureNotifyMask | FocusChangeMask | PropertyChangeMask | KeyPressMask | ButtonPressMask);
  return win;
}
static void set_atoms(Window w, const char *prop, int n, const Atom *values) { XChangeProperty(d, w, A(prop), XA_ATOM, 32, PropModeReplace, (const unsigned char *) values, n); }
static void set_type(Window w, const char *type) { Atom a = A(type); set_atoms(w, "_NET_WM_WINDOW_TYPE", 1, &a); }
static void geom(Window w, int *x, int *y, int *wd, int *ht) {
  Window r, child; unsigned bw, depth, uw, uh; int gx, gy;
  XGetGeometry(d, w, &r, &gx, &gy, &uw, &uh, &bw, &depth);
  XTranslateCoordinates(d, w, root, 0, 0, x, y, &child); *wd = uw; *ht = uh;
}
static Window focused(void) { Window f; int rev; XGetInputFocus(d, &f, &rev); return f; }
/* Events of a type on a window that are waiting; the last is kept. */
static int drain(Window w, int type, XEvent *last) {
  XSync(d, False); XEvent e; int n = 0;
  while (XCheckTypedWindowEvent(d, w, type, &e)) { n++; if (last) *last = e; }
  return n;
}
static void drop(Window w) { XDestroyWindow(d, w); settle(); }
