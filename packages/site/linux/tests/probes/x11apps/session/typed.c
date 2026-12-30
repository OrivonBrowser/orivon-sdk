// typed.c: what a text typed reaches an X program as, through its input method, as a toolkit reads it.
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/keysym.h>
#include <locale.h>
#include <stdio.h>
int main (void) {
  setlocale(LC_ALL, ""); XSetLocaleModifiers("");
  Display *d = XOpenDisplay(NULL);
  if (!d) return 1;
  Window w = XCreateSimpleWindow(d, DefaultRootWindow(d), 0, 0, 800, 600, 0, 0, 0xffffff);
  XSelectInput(d, w, KeyPressMask | FocusChangeMask); XMapWindow(d, w);
  XIM im = XOpenIM(d, NULL, NULL, NULL);
  XIC ic = im ? XCreateIC(im, XNInputStyle, XIMPreeditNothing | XIMStatusNothing, XNClientWindow, w, NULL) : NULL;
  if (ic) XSetICFocus(ic);
  char line[512]; int n = 0;
  puts("ready"); fflush(stdout);
  for (;;) {
    XEvent e; XNextEvent(d, &e);
    if (e.type == MappingNotify) XRefreshKeyboardMapping(&e.xmapping);
    if (XFilterEvent(&e, None) || e.type != KeyPress) continue;
    char s[32]; KeySym k = 0; Status st;
    int len = ic ? Xutf8LookupString(ic, &e.xkey, s, sizeof s - 1, &k, &st) : XLookupString(&e.xkey, s, sizeof s - 1, &k, NULL);
    if (k == XK_Return) { printf("typed=%.*s\n", n, line); fflush(stdout); n = 0; continue; }
    if (len > 0 && n + len < (int) sizeof line) for (int i = 0; i < len; i++) line[n++] = s[i];
  }
}
