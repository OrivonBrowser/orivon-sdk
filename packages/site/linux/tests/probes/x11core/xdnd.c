// XDND (version 5) in Xlib: a source window that is dragged from, and a target window that takes text and files. A drag
// between them is X to X; the "drop" step (from the computer) goes through the window manager, which is the source.
#include "x.h"
#include <X11/Xatom.h>
#include <time.h>

static Window src, sink, over;
static int dragging, accepted, finished;
static const char *said = "from-source";

static void client(Window to, const char *type, long a, long b, long c, long e, long f) {
  XEvent ev = { .xclient = { .type = ClientMessage, .window = to, .message_type = A(type), .format = 32 } };
  ev.xclient.data.l[0] = a; ev.xclient.data.l[1] = b; ev.xclient.data.l[2] = c; ev.xclient.data.l[3] = e; ev.xclient.data.l[4] = f;
  XSendEvent(d, to, False, 0, &ev);
}
static int aware(Window w) {
  Atom t; int f; unsigned long n, after; unsigned char *p = 0; int v = 0;
  XGetWindowProperty(d, w, A("XdndAware"), 0, 1, False, AnyPropertyType, &t, &f, &n, &after, &p);
  if (p) { if (n) v = *(long *) p; XFree(p); }
  return v;
}
/* The deepest window with XdndAware under the pointer. */
static Window target_at(int x, int y) {
  Window w = root, child = None; int cx, cy;
  while (XTranslateCoordinates(d, root, w, x, y, &cx, &cy, &child) && child != None) { w = child; if (aware(w)) return w; }
  return None;
}
static char wanted[64];
static int dropX, dropY;

static void take(Window from, Time when) {
  XConvertSelection(d, A("XdndSelection"), A(wanted), A("DROPPED"), sink, when);
}
static void on(XEvent *e) {
  if (e->type == ButtonPress && e->xbutton.window == src) {
    dragging = 1; over = None; accepted = 0;
    XSetSelectionOwner(d, A("XdndSelection"), src, e->xbutton.time);
    XGrabPointer(d, src, False, ButtonReleaseMask | PointerMotionMask, GrabModeAsync, GrabModeAsync, None, None, e->xbutton.time);
  } else if (e->type == MotionNotify && dragging) {
    Window t = target_at(e->xmotion.x_root, e->xmotion.y_root);
    if (t != over) {
      if (over) client(over, "XdndLeave", src, 0, 0, 0, 0);
      over = t; accepted = 0;
      if (over) client(over, "XdndEnter", src, 5L << 24, A("UTF8_STRING"), 0, 0);
    }
    if (over) client(over, "XdndPosition", src, 0, ((long) e->xmotion.x_root << 16) | e->xmotion.y_root, e->xmotion.time, A("XdndActionCopy"));
  } else if (e->type == ButtonRelease && dragging) {
    dragging = 0; XUngrabPointer(d, e->xbutton.time);
    if (over && accepted) client(over, "XdndDrop", src, 0, e->xbutton.time, 0, 0);
    else { if (over) client(over, "XdndLeave", src, 0, 0, 0, 0); printf("released without a target (over %lx accepted %d)\n", over, accepted); }
  } else if (e->type == SelectionRequest && e->xselectionrequest.selection == A("XdndSelection")) {
    XSelectionRequestEvent *r = &e->xselectionrequest;
    XEvent reply = { .xselection = { .type = SelectionNotify, .requestor = r->requestor, .selection = r->selection, .target = r->target, .property = r->property, .time = r->time } };
    XChangeProperty(d, r->requestor, r->property, r->target, 8, PropModeReplace, (const unsigned char *) said, strlen(said));
    XSendEvent(d, r->requestor, False, 0, &reply);
  } else if (e->type == ClientMessage) {
    Atom m = e->xclient.message_type; long *l = e->xclient.data.l;
    if (m == A("XdndStatus")) accepted = l[1] & 1;
    else if (m == A("XdndFinished")) { puts("source: finished"); finished = 1; }
    else if (m == A("XdndEnter")) {
      wanted[0] = 0;
      Atom types[16]; int n = 0;
      if (l[1] & 1) { Atom t; int f; unsigned long c, after; unsigned char *p = 0; XGetWindowProperty(d, l[0], A("XdndTypeList"), 0, 16, False, XA_ATOM, &t, &f, &c, &after, &p);
        for (unsigned i = 0; i < c && n < 16; i++) types[n++] = ((Atom *) p)[i]; if (p) XFree(p); }
      else for (int i = 2; i < 5; i++) if (l[i]) types[n++] = l[i];
      printf("target: enter, version %ld, types", l[1] >> 24);
      for (int i = 0; i < n; i++) {
        char *name = XGetAtomName(d, types[i]); printf(" %s", name);
        if (!strcmp(name, "text/uri-list") || (!wanted[0] && (!strcmp(name, "UTF8_STRING") || !strncmp(name, "text/plain", 10)))) snprintf(wanted, sizeof wanted, "%s", name);
        XFree(name);
      }
      puts("");
    } else if (m == A("XdndPosition")) {
      dropX = l[2] >> 16; dropY = l[2] & 0xffff;
      client(l[0], "XdndStatus", sink, 1, 0, 0, A("XdndActionCopy"));
    } else if (m == A("XdndDrop")) { said = said; take(l[0], l[2]); XSetInputFocus(d, sink, RevertToParent, CurrentTime); XFlush(d); 
      XChangeProperty(d, sink, A("DROPSOURCE"), XA_WINDOW, 32, PropModeReplace, (unsigned char *) &l[0], 1); }
    else if (m == A("XdndLeave")) puts("target: leave");
  } else if (e->type == SelectionNotify && e->xselection.selection == A("XdndSelection")) {
    Atom t; int f; unsigned long n, after; unsigned char *p = 0; long from = first(sink, A("DROPSOURCE"));
    if (e->xselection.property) XGetWindowProperty(d, sink, A("DROPPED"), 0, 4096, True, AnyPropertyType, &t, &f, &n, &after, &p);
    printf("got %s at %d,%d as %s\n", p ? (char *) p : "nothing", dropX, dropY, wanted);
    if (p && !strcmp(wanted, "text/uri-list")) {
      char path[512]; snprintf(path, sizeof path, "%s", (char *) p + (strncmp((char *) p, "file://", 7) ? 0 : 7));
      path[strcspn(path, "\r\n")] = 0;
      FILE *file = fopen(path, "r"); char line[128] = "(unreadable)";
      if (file) { if (fgets(line, sizeof line, file)) line[strcspn(line, "\n")] = 0; fclose(file); }
      printf("read %s\n", line);
    }
    if (p) XFree(p);
    client(from, "XdndFinished", sink, 1, A("XdndActionCopy"), 0, 0);
  }
  fflush(stdout);
}

int main(void) {
  open_display();
  src = make(50, 100, 250, 200, "source"); sink = make(450, 100, 250, 200, "sink");
  XSizeHints h = { .flags = USPosition | PMinSize | PMaxSize, .x = 50, .y = 100, .min_width = 250, .min_height = 200, .max_width = 250, .max_height = 200 };
  XSetWMNormalHints(d, src, &h); h.x = 450; XSetWMNormalHints(d, sink, &h);
  long version = 5; XChangeProperty(d, sink, A("XdndAware"), XA_ATOM, 32, PropModeReplace, (unsigned char *) &version, 1);
  XSelectInput(d, src, ButtonPressMask | ButtonReleaseMask | PointerMotionMask);
  XMapWindow(d, src); XMapWindow(d, sink); settle_ms(1500);
  int x, y, w, ht; geom(src, &x, &y, &w, &ht); printf("source %d,%d %dx%d\n", x, y, w, ht); geom(sink, &x, &y, &w, &ht); printf("sink %d,%d %dx%d\n# ready\n", x, y, w, ht); fflush(stdout);
  time_t end = time(0) + 150;
  while (time(0) < end) { XEvent e; if (XPending(d)) { XNextEvent(d, &e); on(&e); } else usleep(20000); }
  puts("# failed 0");
  return 0;
}
