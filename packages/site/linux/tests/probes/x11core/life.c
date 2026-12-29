// The tab resized, and a client that dies while it holds grabs.
#include "x.h"
#include <spawn.h>
#include <sys/wait.h>
extern char **environ;

static void report(Window a, Window b, const char *when) {
  int x, y, w, h, rx, ry, rw, rh; long wa[4];
  geom(root, &rx, &ry, &rw, &rh); geom(a, &x, &y, &w, &h);
  int n = words(root, A("_NET_WORKAREA"), wa, 4);
  int bx, by, bw, bh; geom(b, &bx, &by, &bw, &bh);
  printf("# %s root %dx%d main %dx%d floating %dx%d+%d+%d workarea %ldx%ld\n", when, rw, rh, w, h, bw, bh, bx, by, n == 4 ? wa[2] : -1, n == 4 ? wa[3] : -1);
}

int main(int argc, char **argv) {
  if (argc > 1) {
    open_display();
    Window w = make(0, 0, 100, 80, "holder"); XMapWindow(d, w); settle_ms(1500);
    int p = XGrabPointer(d, w, False, ButtonPressMask, GrabModeAsync, GrabModeAsync, None, None, CurrentTime);
    int k = XGrabKeyboard(d, w, False, GrabModeAsync, GrabModeAsync, CurrentTime);
    XGrabServer(d); XSync(d, False);
    printf("# holder grabbed %d %d\n", p, k); fflush(stdout);
    _exit(0);
  }
  open_display();
  Window a = make(0, 0, 200, 100, "main"); XMapWindow(d, a); settle_ms(2000);
  Window b = make(450, 350, 300, 200, "floating");
  XSizeHints s; memset(&s, 0, sizeof s); s.flags = USPosition; XSetWMNormalHints(d, b, &s);
  XMapWindow(d, b); settle_ms(1000);
  report(a, b, "before");
  pid_t child; char *args[] = { argv[0], "holder", NULL };
  ok(posix_spawn(&child, argv[0], NULL, NULL, args, environ) == 0, "life.spawn-second-client", "no");
  int status; waitpid(child, &status, 0);
  settle_ms(1500);
  ok(XGrabPointer(d, a, False, ButtonPressMask, GrabModeAsync, GrabModeAsync, None, None, CurrentTime) == GrabSuccess, "life.grab-freed-by-death", "still held");
  XUngrabPointer(d, CurrentTime);
  Window c = make(0, 0, 80, 60, "after"); XMapWindow(d, c); settle_ms(1200);
  XWindowAttributes at; XGetWindowAttributes(d, c, &at);
  ok(at.map_state == IsViewable, "life.server-serves-after-grab-death", "state %d", at.map_state);
  long v[16]; ok(words(root, A("_NET_CLIENT_LIST"), v, 16) == 3, "life.dead-client-unlisted", "%d", words(root, A("_NET_CLIENT_LIST"), v, 16));
  drop(c);
  printf("# ready\n"); fflush(stdout); sleep(6);
  report(a, b, "small");
  printf("# small\n"); fflush(stdout); sleep(6);
  report(a, b, "large");
  printf("# failed %d\n", failed);
  return 0;
}
