// What a person types arrives in an X program as text: non-ASCII letters, symbols, and what the browser composed, read the
// way toolkits read it (an input context and Xutf8LookupString) and the way older programs do (XLookupString). Also a
// UTF-8 title, urgency and an icon, which the page's row may show.
#include "x.h"
#include <X11/keysym.h>
#include <X11/Xlocale.h>

int main(void) {
  const char *loc = setlocale(LC_ALL, "");
  open_display();
  ok(loc != 0, "uni.locale", "setlocale failed");
  ok(XSupportsLocale(), "uni.xlib-supports-locale", "no");
  XSetLocaleModifiers("");
  XIM im = XOpenIM(d, 0, 0, 0);
  ok(im != 0, "uni.xim", "XOpenIM failed");
  Window w = make(0, 0, 400, 300, "plain");
  XStoreName(d, w, "plain");
  const char *title = "Zürich – файл 😀";
  XChangeProperty(d, w, A("_NET_WM_NAME"), A("UTF8_STRING"), 8, PropModeReplace, (const unsigned char *) title, strlen(title));
  XSelectInput(d, w, KeyPressMask);
  XWMHints hints = { .flags = XUrgencyHint | InputHint, .input = True }; XSetWMHints(d, w, &hints);
  XMapWindow(d, w);
  XIC ic = im ? XCreateIC(im, XNInputStyle, XIMPreeditNothing | XIMStatusNothing, XNClientWindow, w, XNFocusWindow, w, NULL) : 0;
  ok(ic != 0, "uni.xic", "XCreateIC failed");
  settle();
  puts("# ready"); fflush(stdout);
  char all[512] = ""; char plain[256] = ""; int returns = 0;
  for (int i = 0; i < 3000 && !returns; i++) {
    while (XPending(d)) {
      XEvent e; XNextEvent(d, &e);
      if (e.type == MappingNotify) { XRefreshKeyboardMapping(&e.xmapping); puts("# mapping"); continue; }
      if (XFilterEvent(&e, None) || e.type != KeyPress) continue;
      KeySym sym = 0; char buf[64]; Status st; int n = ic ? Xutf8LookupString(ic, &e.xkey, buf, sizeof buf - 1, &sym, &st) : 0;
      buf[n] = 0;
      if (sym == XK_Return) { returns = 1; break; }
      strncat(all, buf, sizeof all - strlen(all) - 1);
      printf("# key %s text '%s'\n", sym ? XKeysymToString(sym) : "?", buf);
      char l[16]; KeySym s2; int m = XLookupString(&e.xkey, l, sizeof l - 1, &s2, 0); l[m] = 0; strncat(plain, l, sizeof plain - strlen(plain) - 1);
    }
    usleep(50000);
  }
  printf("# text [%s]\n# latin1 bytes %zu\n", all, strlen(plain));
  ok(!strcmp(all, "aé€ßΩж😀ñÅ"), "uni.typed-text", "got [%s]", all);
  printf("# failed %d\n", failed);
  return failed != 0;
}
