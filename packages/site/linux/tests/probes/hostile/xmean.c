/* xmean [rounds]: an X client that tells its window manager nonsense: properties of the wrong kind, size and number,
   windows that are each other's parents, client messages at random, a selection owned and never given. At the end an
   ordinary window stands, and says every key it is given. _NET_CLOSE_WINDOW is left out: a window manager ends the
   program whose window it closes when the window takes no WM_DELETE_WINDOW. */
#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static unsigned seed = 7;
static unsigned below (unsigned n) { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed % n; }
static long edge (void) { static const long e[] = { 0, 1, -1, 0x7fffffff, -2147483647L - 1, 65535, 32768, 100000 }; return below (2) ? (long) below (400) : e[below (8)]; }
static int errors;
static int ignore (Display *d, XErrorEvent *e) { errors++; return 0; }

int main (int argc, char **argv) {
  int rounds = argc > 1 ? atoi (argv[1]) : 1500;
  setvbuf (stdout, NULL, _IOLBF, 0);
  Display *d = XOpenDisplay (NULL);
  if (!d) { printf ("xmean: no display\n"); return 1; }
  XSetErrorHandler (ignore);
  Window root = DefaultRootWindow (d), w[8] = { 0 };
  const char *names[] = { "WM_NAME", "WM_CLASS", "WM_HINTS", "WM_NORMAL_HINTS", "WM_TRANSIENT_FOR", "WM_PROTOCOLS", "_NET_WM_NAME", "_NET_WM_ICON", "_NET_WM_WINDOW_TYPE", "_NET_WM_STATE", "_MOTIF_WM_HINTS", "_NET_WM_PID", "WM_CLIENT_LEADER", "_NET_WM_USER_TIME_WINDOW", "_GTK_FRAME_EXTENTS", "_NET_STARTUP_ID", "_NET_WM_SYNC_REQUEST_COUNTER", "_NET_WM_OPAQUE_REGION", "WM_WINDOW_ROLE" };
  const char *messages[] = { "_NET_WM_STATE", "_NET_ACTIVE_WINDOW", "_NET_WM_MOVERESIZE", "WM_CHANGE_STATE", "_NET_MOVERESIZE_WINDOW", "_NET_WM_DESKTOP", "_NET_RESTACK_WINDOW" };
  const char *types[] = { "ATOM", "CARDINAL", "STRING", "UTF8_STRING", "WINDOW", "WM_HINTS", "WM_SIZE_HINTS" };
  static unsigned char data[262144];
  for (size_t i = 0; i < sizeof data; i++) data[i] = below (256);
  for (int i = 0; i < rounds; i++) {
    int k = below (8);
    if (!w[k]) { w[k] = XCreateSimpleWindow (d, root, below (900) - 100, below (700) - 100, 1 + below (below (20) ? 300 : 30000), 1 + below (300), 0, 0, below (0xffffff)); }
    switch (below (9)) {
      case 0: XMapWindow (d, w[k]); break;
      case 1: XUnmapWindow (d, w[k]); break;
      case 2: XDestroyWindow (d, w[k]); w[k] = 0; break;
      case 3: {
        Atom type = XInternAtom (d, types[below (7)], False);
        int format = (int[]) { 8, 16, 32 }[below (3)], count = below (10) ? below (20) : below (30000);
        static long longs[30000];
        for (int j = 0; j < count; j++) longs[j] = j % 3 ? edge () : (long) (w[below (8)] ? w[below (8)] : root);
        XChangeProperty (d, w[k], XInternAtom (d, names[below (19)], False), type, format, below (5) ? PropModeReplace : PropModeAppend, format == 8 ? data : (unsigned char *) longs, format == 8 ? count * 8 : count);
        break;
      }
      case 4: XSetTransientForHint (d, w[k], w[below (8)] ? w[below (8)] : root); break;
      case 5: {
        XEvent e = { 0 };
        e.xclient.type = ClientMessage; e.xclient.window = w[k]; e.xclient.format = 32; e.xclient.message_type = XInternAtom (d, messages[below (7)], False);
        for (int j = 0; j < 5; j++) e.xclient.data.l[j] = edge ();
        XSendEvent (d, root, False, SubstructureNotifyMask | SubstructureRedirectMask, &e);
        break;
      }
      case 6: XSetSelectionOwner (d, below (2) ? XInternAtom (d, "CLIPBOARD", False) : XA_PRIMARY, w[k], CurrentTime); break;
      case 7: XMoveResizeWindow (d, w[k], (int) edge (), (int) edge (), 1 + below (65535), 1 + below (65535)); break;
      default: XRaiseWindow (d, w[k]); break;
    }
    if (i % 100 == 99) { XSync (d, False); printf ("xmean: %d rounds, %d errors\n", i + 1, errors); }
  }
  for (int k = 0; k < 8; k++) if (w[k]) XDestroyWindow (d, w[k]);
  Window end = XCreateSimpleWindow (d, root, 0, 0, 400, 300, 0, 0, 0x30a030);
  XStoreName (d, end, "after");
  XSelectInput (d, end, KeyPressMask | ButtonPressMask | ExposureMask | StructureNotifyMask);
  XMapRaised (d, end);
  printf ("xmean: done, %d errors\n", errors);
  for (;;) {
    XEvent e; XNextEvent (d, &e);
    if (e.type == KeyPress) printf ("xmean: key %u\n", e.xkey.keycode);
    if (e.type == ButtonPress) printf ("xmean: click\n");
  }
}
