// Window manager cases in a browser: titles a program gets wrong, put away and back at once, a raise, and a
// window put away before its first picture.
#include "../x11core/x.h"

static void title_bytes(Window w, const unsigned char *bytes, int n) {
  XChangeProperty(d, w, XA_WM_NAME, A("COMPOUND_TEXT"), 8, PropModeReplace, bytes, n);
}
static int viewable(Window w) { XWindowAttributes at; XGetWindowAttributes(d, w, &at); return at.map_state == IsViewable; }

int main(void) {
  open_display();
  Window a = make(0, 0, 300, 200, "main"); XMapWindow(d, a); settle_ms(2500);
  Window b = make(40, 60, 300, 200, "second"); XMapWindow(d, b); settle_ms(1500);

  /* An extended segment whose length bytes are below 128: the reader must go on. */
  static const unsigned char bad[] = { 0x1b, 0x25, 0x2f, 0x30, 0, 0, 0x41, 0x42 };
  title_bytes(b, bad, sizeof bad); settle_ms(1500);
  Window c = make(100, 100, 120, 80, "after the title"); XMapWindow(d, c); settle_ms(1500);
  ok(viewable(c) && first(c, A("WM_STATE")) == 1, "title.bad-segment", "the display no longer answers: state %ld", first(c, A("WM_STATE")));
  XDestroyWindow(d, c); settle();

  /* Put away and asked back in one breath. */
  XIconifyWindow(d, b, DefaultScreen(d)); msg(b, "_NET_ACTIVE_WINDOW", 1, CurrentTime, 0, 0); settle_ms(2000);
  ok(viewable(b) && first(b, A("WM_STATE")) == 1 && has(root, A("_NET_CLIENT_LIST"), b), "iconify.back-at-once", "viewable %d state %ld", viewable(b), first(b, A("WM_STATE")));

  /* A raise gives no keyboard. */
  ok(viewable(b), "raise.precondition", "b is not shown");
  msg(a, "_NET_ACTIVE_WINDOW", 1, CurrentTime, 0, 0); settle_ms(1000);
  Window before = focused();
  XRaiseWindow(d, b); settle_ms(1000);
  ok(before == a && focused() == a, "raise.keeps-keyboard", "focus 0x%lx then 0x%lx, a 0x%lx b 0x%lx", before, focused(), a, b);

  /* Put away before anything of it was drawn: it has a row. The picture shows it. */
  Window e = make(20, 20, 200, 120, "born small"); XMapWindow(d, e); XIconifyWindow(d, e, DefaultScreen(d));
  settle_ms(2000);
  ok(first(e, A("WM_STATE")) == 3, "iconify.before-picture", "state %ld", first(e, A("WM_STATE")));

  printf("# done %d failed\n", failed); fflush(stdout);
  /* The steps press its row. */
  for (int i = 0; i < 60 && first(e, A("WM_STATE")) != 1; i++) settle_ms(500);
  ok(first(e, A("WM_STATE")) == 1 && viewable(e) && focused() == e, "iconify.row-brings-back", "state %ld viewable %d focus 0x%lx", first(e, A("WM_STATE")), viewable(e), focused());
  settle_ms(3000);
  return 0;
}
