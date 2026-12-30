// Two floating windows that overlap: the one drawn on top takes the click, also after a program raised or lowered one.
#include "x.h"

static Window a, b;

/* The window the next button press lands on: 'a', 'b', 'm' for the filling one, '-' for none. */
static char pressed(const char *say) {
  XEvent e;
  Window all[2] = { a, b };
  for (int i = 0; i < 2; i++) while (XCheckTypedWindowEvent(d, all[i], ButtonPress, &e)) {}
  puts(say); fflush(stdout);
  for (int i = 0; i < 1200; i++) {
    XSync(d, False);
    if (XCheckTypedEvent(d, ButtonPress, &e)) return e.xbutton.window == a ? 'a' : e.xbutton.window == b ? 'b' : 'm';
    usleep(50000);
  }
  return '-';
}
static char stacked(void) {
  long v[16]; int n = words(root, A("_NET_CLIENT_LIST_STACKING"), v, 16);
  return n <= 0 ? '-' : (Window) v[n - 1] == a ? 'a' : (Window) v[n - 1] == b ? 'b' : 'm';
}
static Window floating(int x, int y, const char *title, unsigned long colour) {
  Window w = make(x, y, 300, 200, title);
  XSetWindowBackground(d, w, colour);
  XSizeHints h = { .flags = USPosition | PMinSize | PMaxSize, .x = x, .y = y, .min_width = 300, .min_height = 200, .max_width = 300, .max_height = 200 };
  XSetWMNormalHints(d, w, &h);
  XMapWindow(d, w); settle();
  return w;
}

int main(void) {
  open_display();
  Window m = make(0, 0, 400, 300, "main"); XMapWindow(d, m); settle();
  a = floating(100, 100, "A", 0xcc2222);
  b = floating(250, 180, "B", 0x22aa22);
  int ax, ay, w, h; geom(a, &ax, &ay, &w, &h);
  printf("# a %d %d\n", ax, ay);
  char got = pressed("# s1"); ok(got == 'b', "stack.newer-on-top-takes-click", "the press went to %c", got);
  XRaiseWindow(d, a); settle();
  got = pressed("# s2"); ok(got == stacked(), "stack.click-after-raise-follows-stacking", "press to %c, stacking says %c", got, stacked());
  printf("# raised %c\n", got);
  XLowerWindow(d, a); settle();
  got = pressed("# s3"); ok(got == stacked(), "stack.click-after-lower-follows-stacking", "press to %c, stacking says %c", got, stacked());
  printf("# lowered %c\n", got);
  XStoreName(d, b, "B waits"); XIconifyWindow(d, b, 0); settle();
  XStoreName(d, b, "B has news"); settle_ms(1500);
  puts("# s4"); fflush(stdout); sleep(8);
  printf("# failed %d\n", failed);
  return failed != 0;
}
