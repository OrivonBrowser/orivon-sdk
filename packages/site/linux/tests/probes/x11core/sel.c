// The clipboard between an X program and the page: it owns CLIPBOARD (c small, b 20 MB, with INCR), and on Control+v reads it.
#include "x.h"
#include <X11/keysym.h>

static char *mine; static long mineLen; static Time when;
static Atom UTF, TARGETS, INCR, CLIP, PROP;
struct send { Window w; Atom p, t; long at; int on; } out;

static void answer(XSelectionRequestEvent *q) {
  XEvent r; memset(&r, 0, sizeof r);
  r.xselection.type = SelectionNotify; r.xselection.requestor = q->requestor; r.xselection.selection = q->selection;
  r.xselection.target = q->target; r.xselection.time = q->time; r.xselection.property = q->property;
  if (q->target == TARGETS) { Atom l[2] = { TARGETS, UTF }; XChangeProperty(d, q->requestor, q->property, XA_ATOM, 32, PropModeReplace, (void *) l, 2); }
  else if (q->target == UTF && mineLen > 60000) {
    XSelectInput(d, q->requestor, PropertyChangeMask); long n = mineLen;
    XChangeProperty(d, q->requestor, q->property, INCR, 32, PropModeReplace, (void *) &n, 1);
    out = (struct send) { q->requestor, q->property, UTF, 0, 1 };
  } else if (q->target == UTF) XChangeProperty(d, q->requestor, q->property, UTF, 8, PropModeReplace, (void *) mine, mineLen);
  else r.xselection.property = None;
  XSendEvent(d, q->requestor, False, 0, &r);
}
static void own(Window w, long len, const char *head) {
  mine = malloc(len + 1); for (long i = 0; i < len; i++) mine[i] = 'a' + i % 23;
  memcpy(mine, head, strlen(head)); mineLen = len; mine[len] = 0;
  XSetSelectionOwner(d, CLIP, w, when);
  printf("# owns %ld %s\n", len, XGetSelectionOwner(d, CLIP) == w ? "yes" : "no");
}
/* What was read, whole, by INCR where it is sent so. */
static void got(Window w, XSelectionEvent *s) {
  if (s->property == None) { printf("# paste none\n"); return; }
  Atom type; int fmt; unsigned long n, after; unsigned char *data = 0;
  XGetWindowProperty(d, w, PROP, 0, 1 << 24, True, AnyPropertyType, &type, &fmt, &n, &after, &data);
  static char head[64]; long total = 0;
  if (s->target == TARGETS) {
    printf("# targets"); for (unsigned long i = 0; i < n; i++) { char *a = XGetAtomName(d, ((Atom *) data)[i]); printf(" %s", a); XFree(a); } puts("");
    XFree(data); XConvertSelection(d, CLIP, XInternAtom(d, "TIMESTAMP", False), PROP, w, when); return;
  }
  if (s->target == XInternAtom(d, "TIMESTAMP", False)) { printf("# timestamp %lu type %s\n", n ? (unsigned long) ((long *) data)[0] : 0, XGetAtomName(d, type)); XFree(data); XConvertSelection(d, CLIP, UTF, PROP, w, when); return; }
  if (type == INCR) {
    XFree(data);
    for (;;) {
      XEvent e; do XWindowEvent(d, w, PropertyChangeMask, &e); while (e.xproperty.atom != PROP || e.xproperty.state != PropertyNewValue);
      XGetWindowProperty(d, w, PROP, 0, 1 << 24, True, AnyPropertyType, &type, &fmt, &n, &after, &data);
      if (!n) { XFree(data); break; }
      if (!total) memcpy(head, data, n < 20 ? n : 20);
      total += n; XFree(data);
    }
    printf("# paste %ld incr %.12s\n", total, head);
  } else { printf("# paste %lu %.40s\n", n, data ? (char *) data : ""); XFree(data); }
}

int main(void) {
  open_display();
  UTF = A("UTF8_STRING"); TARGETS = A("TARGETS"); INCR = A("INCR"); CLIP = A("CLIPBOARD"); PROP = A("P");
  Window w = make(0, 0, 200, 100, "sel"); XMapWindow(d, w);
  printf("# ready\n"); fflush(stdout);
  for (;;) {
    XEvent e; XNextEvent(d, &e);
    if (e.type == SelectionRequest) answer(&e.xselectionrequest);
    else if (e.type == SelectionNotify) got(w, &e.xselection);
    else if (e.type == SelectionClear) printf("# lost\n");
    else if (e.type == PropertyNotify && out.on && e.xproperty.window == out.w && e.xproperty.atom == out.p && e.xproperty.state == PropertyDelete) {
      long n = mineLen - out.at; if (n > 60000) n = 60000;
      XChangeProperty(d, out.w, out.p, out.t, 8, PropModeReplace, (void *) (mine + out.at), n); out.at += n; if (!n) { out.on = 0; printf("# sent all\n"); }
    } else if (e.type == KeyPress) {
      when = e.xkey.time;
      KeySym k = XLookupKeysym(&e.xkey, 0);
      if (k == XK_c) own(w, 20, "from-x:");
      if (k == XK_b) own(w, 20000000, "big-x:");
      if (k == XK_v && (e.xkey.state & ControlMask)) XConvertSelection(d, CLIP, TARGETS, PROP, w, when);
      if (k == XK_q) break;
    }
    fflush(stdout);
  }
  printf("# failed 0\n"); XCloseDisplay(d); return 0;
}
