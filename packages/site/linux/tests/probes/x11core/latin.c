// An old X program that offers its copy as STRING alone, which ICCCM defines as Latin-1: a Wayland program (and the page)
// must be given the same letters, as UTF-8. Starts tests/run/clients/clip.wasm, which pastes on "p".
#include "x.h"
#include <X11/Xatom.h>
#include <spawn.h>
#include <signal.h>
#include <sys/wait.h>
extern char **environ;

int main(void) {
  open_display();
  Window w = make(0, 0, 400, 300, "X side"); XMapWindow(d, w); settle();
  pid_t child; char *args[] = { "/orivon/app/clip.wasm", 0 };
  ok(posix_spawn(&child, args[0], 0, 0, args, environ) == 0, "latin.spawned", "no spawn");
  settle_ms(2000);
  XSetSelectionOwner(d, A("CLIPBOARD"), w, CurrentTime); XSync(d, False);
  ok(XGetSelectionOwner(d, A("CLIPBOARD")) == w, "latin.owns", "not the owner");
  puts("# ready"); fflush(stdout);
  int asked = 0;
  XSelectInput(d, w, KeyPressMask);
  // No limit of its own: how long the steps take is the machine's, and the run has one.
  for (;;) {
    if (!XPending(d)) { usleep(50000); continue; }
    XEvent e; XNextEvent(d, &e);
    // The other way round: what the page pasted, asked for as STRING on a key press.
    if (e.type == KeyPress && !asked) { asked = 1; XConvertSelection(d, A("CLIPBOARD"), XA_STRING, A("GOT"), w, e.xkey.time); }
    if (e.type == SelectionNotify) {
      Atom t; int f; unsigned long n = 0, after; unsigned char *p = 0;
      if (e.xselection.property) XGetWindowProperty(d, w, A("GOT"), 0, 64, True, AnyPropertyType, &t, &f, &n, &after, &p);
      ok(p && n == 6 && !memcmp(p, "caf\xe9 \xfc", 6), "latin.page-to-x-string", "%lu bytes %s", n, p ? (char *) p : "(refused)");
      if (p) XFree(p);
      printf("# failed %d\n", failed); fflush(stdout); break;
    }
    if (e.type != SelectionRequest) continue;
    XSelectionRequestEvent *r = &e.xselectionrequest;
    XEvent reply = { .xselection = { .type = SelectionNotify, .requestor = r->requestor, .selection = r->selection, .target = r->target, .property = r->property, .time = r->time } };
    if (r->target == A("TARGETS")) { Atom t[2] = { A("TARGETS"), XA_STRING }; XChangeProperty(d, r->requestor, r->property, XA_ATOM, 32, PropModeReplace, (unsigned char *) t, 2); }
    else if (r->target == XA_STRING) XChangeProperty(d, r->requestor, r->property, XA_STRING, 8, PropModeReplace, (const unsigned char *) "caf\xe9 \xfc", 6);
    else reply.xselection.property = None;
    XSendEvent(d, r->requestor, False, 0, &reply); XFlush(d);
    char *name = XGetAtomName(d, r->target); printf("# asked %s\n", name); fflush(stdout); XFree(name);
  }
  kill(child, 9); waitpid(child, 0, 0);
  return failed != 0;
}
