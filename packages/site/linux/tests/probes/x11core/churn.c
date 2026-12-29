// Windows made and destroyed as fast as a program can, at every step of their life: the manager says nothing of it, and
// lists only what is left.
#include "x.h"

int main(void) {
  open_display();
  Window m = make(0, 0, 400, 300, "main"); XMapWindow(d, m); settle();
  Atom states[2] = { A("_NET_WM_STATE_MAXIMIZED_VERT"), A("_NET_WM_STATE_MAXIMIZED_HORZ") };
  for (int i = 0; i < 300; i++) {
    Window w = make(10, 40, 100 + i % 50, 80, "churn");
    XSetTransientForHint(d, w, i % 3 ? m : w);
    if (i % 5 == 0) set_atoms(w, "_NET_WM_STATE", 2, states);
    XMapWindow(d, w);
    if (i % 2) XSync(d, False);
    if (i % 4 == 1) usleep(3000);
    if (i % 4 == 2) usleep(12000);
    XStoreName(d, w, "renamed");
    if (i % 7 == 0) XIconifyWindow(d, w, 0);
    if (i % 6 == 0) msg(w, "_NET_ACTIVE_WINDOW", 2, 0, 0, 0);
    if (i % 9 == 0) XRaiseWindow(d, w);
    if (i % 11 == 0) XUnmapWindow(d, w);
    XDestroyWindow(d, w);
  }
  XSync(d, False); settle_ms(5000);
  long v[64]; int n = words(root, A("_NET_CLIENT_LIST"), v, 64);
  ok(n == 1 && (Window) v[0] == m, "churn.only-the-main-window-listed", "%d listed", n);
  ok(focused() == m, "churn.focus-back", "focus on 0x%lx", focused());
  puts("# s1"); fflush(stdout); sleep(4);
  printf("# failed %d\n", failed);
  return failed != 0;
}
