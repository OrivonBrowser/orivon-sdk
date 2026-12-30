// Copy and paste between an X program and a Wayland program in one tab: this X program starts tests/run/clients/clip.wasm,
// which copies on "c" and prints what it pastes on "p".
#include "x.h"
#include <spawn.h>
#include <signal.h>
#include <sys/wait.h>
extern char **environ;

static Window w;
static const char *mine = "from-x";

static void serve(XEvent *e) {
  if (e->type != SelectionRequest) return;
  XSelectionRequestEvent *r = &e->xselectionrequest;
  XEvent reply = { .xselection = { .type = SelectionNotify, .requestor = r->requestor, .selection = r->selection, .target = r->target, .property = r->property, .time = r->time } };
  if (r->target == A("TARGETS")) { Atom t = A("UTF8_STRING"); XChangeProperty(d, r->requestor, r->property, XA_ATOM, 32, PropModeReplace, (unsigned char *) &t, 1); }
  else if (r->target == A("UTF8_STRING")) XChangeProperty(d, r->requestor, r->property, r->target, 8, PropModeReplace, (const unsigned char *) mine, strlen(mine));
  else reply.xselection.property = None;
  XSendEvent(d, r->requestor, False, 0, &reply);
}
/* Waits for an event of this type, answering what asks for the selection meanwhile. */
static int until(int type, XEvent *e, int tenths) {
  for (int i = 0; i < tenths; i++) {
    while (XPending(d)) { XNextEvent(d, e); if (e->type == type) return 1; serve(e); }
    usleep(100000);
  }
  return 0;
}
static const char *take(const char *selection) {
  static char text[256]; XEvent e; text[0] = 0;
  XConvertSelection(d, A(selection), A("UTF8_STRING"), A("GOT"), w, CurrentTime);
  if (!until(SelectionNotify, &e, 50)) return "(no answer)";
  if (e.xselection.property == None) return "(refused)";
  Atom t; int f; unsigned long n, after; unsigned char *p = 0;
  XGetWindowProperty(d, w, A("GOT"), 0, 60, True, AnyPropertyType, &t, &f, &n, &after, &p);
  if (p) { snprintf(text, sizeof text, "%.*s", (int) n, p); XFree(p); }
  return text;
}

int main(void) {
  open_display();
  w = make(0, 0, 400, 300, "X side"); XMapWindow(d, w); settle();
  pid_t child; char *args[] = { "/orivon/app/clip.wasm", 0 };
  int failure = posix_spawn(&child, args[0], 0, 0, args, environ);
  ok(failure == 0, "join.spawned", "%s", strerror(failure));
  XEvent e;
  puts("# s1: copy in the Wayland program"); fflush(stdout);
  if (!until(KeyPress, &e, 1800)) puts("# no key");
  const char *got = take("CLIPBOARD");
  ok(!strcmp(got, "from-wayland"), "sel.wayland-to-x", "%s", got);
  XSetSelectionOwner(d, A("CLIPBOARD"), w, e.xkey.time); XSync(d, False);
  ok(XGetSelectionOwner(d, A("CLIPBOARD")) == w, "sel.x-takes-over", "not the owner");
  puts("# s2: paste in the Wayland program"); fflush(stdout);
  if (!until(KeyPress, &e, 1800)) puts("# no key");
  got = take("CLIPBOARD");
  ok(!strcmp(got, "from-x"), "sel.x-keeps-after-wayland-read", "%s", got);
  kill(child, 9); waitpid(child, 0, 0);
  printf("# failed %d\n", failed);
  return failed != 0;
}
