/* The X half of the bridge probe: a window that fills the canvas and starts the Wayland half beside it. x copies text,
   b copies 3 MB (in one property: under the server's largest request), v prints the clipboard with its targets,
   p the primary selection. */
#include <poll.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/keysym.h>

extern char **environ;
static Display *dpy; static Window win;
static Atom CLIP, UTF8, TARGETS, INCR, PROP;
static Atom XDND_AWARE, XDND_POSITION, XDND_STATUS, XDND_DROP, XDND_FINISHED, XDND_SELECTION, URIS;
static Window source_of_drag;
static unsigned char *mine; static size_t mine_len;

static void say (const char *s) { puts (s); fflush (stdout); }
static unsigned sum (const unsigned char *p, size_t n) { unsigned h = 2166136261u; for (size_t i = 0; i < n; i++) h = (h ^ p[i]) * 16777619; return h; }

static void answer (XSelectionRequestEvent *r);
static int convert (Atom sel, Atom target, unsigned char **out, size_t *len, Atom *type);
static void tell (Window to, Atom message, long a, long b) {
  XEvent e = { 0 };
  e.xclient.type = ClientMessage; e.xclient.window = to; e.xclient.message_type = message; e.xclient.format = 32;
  e.xclient.data.l[0] = win; e.xclient.data.l[1] = a; e.xclient.data.l[4] = b;
  XSendEvent (dpy, to, False, 0, &e); XFlush (dpy);
}

/* A window that takes drops, as XDND says: accept the position, read the files when dropped, say it is done. */
static void dnd (XClientMessageEvent *m) {
  if (m->message_type == XDND_POSITION) { source_of_drag = m->data.l[0]; tell (source_of_drag, XDND_STATUS, 1, 0); }
  else if (m->message_type == XDND_DROP) {
    unsigned char *got; size_t len; Atom type;
    int r = convert (XDND_SELECTION, URIS, &got, &len, &type);
    printf ("x drop %d [%.*s]\n", r, r == 1 ? (int) len : 0, r == 1 ? (char *) got : ""); fflush (stdout);
    tell (source_of_drag, XDND_FINISHED, 1, 0);
  }
}

static void answer (XSelectionRequestEvent *r) {
  XEvent e = { 0 };
  e.xselection.type = SelectionNotify; e.xselection.requestor = r->requestor; e.xselection.selection = r->selection;
  e.xselection.target = r->target; e.xselection.time = r->time; e.xselection.property = None;
  if (r->target == TARGETS) {
    Atom list[] = { TARGETS, UTF8, XA_STRING };
    XChangeProperty (dpy, r->requestor, r->property, XA_ATOM, 32, PropModeReplace, (unsigned char *) list, 3);
    e.xselection.property = r->property;
  } else if ((r->target == UTF8 || r->target == XA_STRING) && mine) {
    XChangeProperty (dpy, r->requestor, r->property, r->target, 8, PropModeReplace, mine, mine_len);
    e.xselection.property = r->property;
  }
  XSendEvent (dpy, r->requestor, False, 0, &e); XFlush (dpy);
}

/* Waits up to ms for an event of a type, answering requests meanwhile. */
static int wait_event (XEvent *e, int type, int ms) {
  for (int left = ms; left > 0; left -= 10) {
    while (XPending (dpy)) {
      XNextEvent (dpy, e);
      if (e->type == SelectionRequest) answer (&e->xselectionrequest);
      else if (e->type == ClientMessage && type != ClientMessage) dnd (&e->xclient);
      else if (e->type == type) return 1;
    }
    struct pollfd p = { ConnectionNumber (dpy), POLLIN, 0 }; poll (&p, 1, 10);
  }
  return 0;
}

static int convert (Atom sel, Atom target, unsigned char **out, size_t *len, Atom *type) {
  XEvent e; XConvertSelection (dpy, sel, target, PROP, win, CurrentTime);
  if (!wait_event (&e, SelectionNotify, 8000)) return -1;
  if (e.xselection.property == None) return 0;
  int fmt; unsigned long n, after; unsigned char *data = NULL;
  XGetWindowProperty (dpy, win, PROP, 0, 1 << 24, False, AnyPropertyType, type, &fmt, &n, &after, &data);
  if (*type != INCR) {
    *len = n * (fmt == 32 ? sizeof (long) : fmt / 8); *out = malloc (*len + 1); memcpy (*out, data, *len); XFree (data);
    XDeleteProperty (dpy, win, PROP); return 1;
  }
  XFree (data); *out = NULL; *len = 0;
  XDeleteProperty (dpy, win, PROP);
  for (;;) {
    do if (!wait_event (&e, PropertyNotify, 8000)) return -1; while (e.xproperty.atom != PROP || e.xproperty.state != PropertyNewValue);
    XGetWindowProperty (dpy, win, PROP, 0, 1 << 24, True, AnyPropertyType, type, &fmt, &n, &after, &data);
    if (n == 0) { XFree (data); return 1; }
    *out = realloc (*out, *len + n); memcpy (*out + *len, data, n); *len += n; XFree (data);
  }
}

static void paste (Atom sel, const char *name) {
  unsigned char *got; size_t len; Atom type; char line[2048] = "";
  int r = convert (sel, TARGETS, &got, &len, &type);
  if (r != 1) { snprintf (line, sizeof line, "x %s nothing (%d)", name, r); say (line); return; }
  snprintf (line, sizeof line, "x %s targets", name);
  for (size_t i = 0; i < len / sizeof (long); i++) { char *a = XGetAtomName (dpy, ((Atom *) got)[i]); strcat (line, " "); strcat (line, a); XFree (a); }
  say (line);
  r = convert (sel, UTF8, &got, &len, &type);
  if (r != 1) snprintf (line, sizeof line, "x %s refused (%d)", name, r);
  else if (len < 80) snprintf (line, sizeof line, "x %s [%.*s]", name, (int) len, got);
  else snprintf (line, sizeof line, "x %s size=%zu sum=%08x", name, len, sum (got, len));
  say (line);
}

static void own (const char *s, size_t n, const char *what) {
  free (mine); mine = malloc (n); memcpy (mine, s, n); mine_len = n;
  XSetSelectionOwner (dpy, CLIP, win, CurrentTime); XFlush (dpy);
  char line[64]; snprintf (line, sizeof line, "x copied %s %s", what, XGetSelectionOwner (dpy, CLIP) == win ? "owns" : "not"); say (line);
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  dpy = XOpenDisplay (NULL);
  if (!dpy) { say ("x no display"); return 1; }
  CLIP = XInternAtom (dpy, "CLIPBOARD", False); UTF8 = XInternAtom (dpy, "UTF8_STRING", False);
  TARGETS = XInternAtom (dpy, "TARGETS", False); INCR = XInternAtom (dpy, "INCR", False); PROP = XInternAtom (dpy, "PROBE", False);
  win = XCreateSimpleWindow (dpy, DefaultRootWindow (dpy), 0, 0, 800, 600, 0, 0, 0x884422);
  XDND_AWARE = XInternAtom (dpy, "XdndAware", False); XDND_POSITION = XInternAtom (dpy, "XdndPosition", False);
  XDND_STATUS = XInternAtom (dpy, "XdndStatus", False); XDND_DROP = XInternAtom (dpy, "XdndDrop", False);
  XDND_FINISHED = XInternAtom (dpy, "XdndFinished", False); XDND_SELECTION = XInternAtom (dpy, "XdndSelection", False);
  URIS = XInternAtom (dpy, "text/uri-list", False);
  unsigned long version = 5;
  XChangeProperty (dpy, win, XDND_AWARE, XA_ATOM, 32, PropModeReplace, (unsigned char *) &version, 1);
  XSelectInput (dpy, win, KeyPressMask | PropertyChangeMask | StructureNotifyMask);
  XMapWindow (dpy, win);
  XEvent e; wait_event (&e, MapNotify, 30000);
  /* The window must be the first on the screen: the other, mapped after it, then floats. */
  sleep (4);
  say ("x ready");
  if (argc > 1) { pid_t p; char *a[] = { argv[1], NULL }; if (posix_spawn (&p, argv[1], NULL, NULL, a, environ)) say ("x spawn failed"); }
  for (;;) {
    if (!wait_event (&e, KeyPress, 1000)) continue;
    KeySym k = XLookupKeysym (&e.xkey, 0);
    if (k == XK_x) own ("from-x h\xc3\xa9 \xf0\x9f\x98\x80", strlen ("from-x h\xc3\xa9 \xf0\x9f\x98\x80"), "text");
    if (k == XK_b) { size_t n = 200000; char *b = malloc (n); memset (b, 'q', n); own (b, n, "big"); free (b); }
    if (k == XK_v) paste (CLIP, "paste");
    if (k == XK_p) paste (XA_PRIMARY, "primary");
  }
}
