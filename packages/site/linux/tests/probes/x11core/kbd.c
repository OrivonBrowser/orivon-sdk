// Keys and scrolling: core keys through an input method, XInput 2 motion with its scroll valuators.
#include "x.h"
#include <locale.h>
#include <X11/keysym.h>
#include <X11/extensions/XInput2.h>

int main(void) {
  setlocale(LC_ALL, "C.UTF-8");
  printf("# locale %s\n", XSupportsLocale() ? "supported" : "unsupported");
  open_display();
  XSetLocaleModifiers("");
  Window w = make(0, 0, 200, 100, "kbd"); XMapWindow(d, w); settle_ms(1500);
  XIM im = XOpenIM(d, 0, 0, 0);
  printf("%s x11.xim-opens\n", im ? "ok" : "not ok");
  XIC ic = im ? XCreateIC(im, XNInputStyle, XIMPreeditNothing | XIMStatusNothing, XNClientWindow, w, XNFocusWindow, w, NULL) : 0;
  if (ic) XSetICFocus(ic);
  int op, ev, err, major = 2, minor = 2;
  if (XQueryExtension(d, "XInputExtension", &op, &ev, &err) && XIQueryVersion(d, &major, &minor) == Success) {
    unsigned char bits[4] = { 0 }; XIEventMask m = { XIAllMasterDevices, sizeof bits, bits };
    XISetMask(bits, XI_Motion); XISetMask(bits, XI_ButtonPress); XISelectEvents(d, w, &m, 1);
    printf("# xi %d.%d\n", major, minor);
  } else puts("not ok xi2.version");
  printf("# ready\n"); fflush(stdout);
  double last[2]; int seen[2] = { 0 };
  for (;;) {
    XEvent e; XNextEvent(d, &e);
    if (XFilterEvent(&e, None)) continue;
    if (e.type == KeyPress) {
      char s[64] = ""; KeySym k = 0; Status st = 0;
      int n = ic ? XmbLookupString(ic, &e.xkey, s, sizeof s - 1, &k, &st) : XLookupString(&e.xkey, s, sizeof s - 1, &k, 0);
      s[n > 0 ? n : 0] = 0;
      printf("# key %s '%s' state %x\n", XKeysymToString(k) ? XKeysymToString(k) : "?", s, e.xkey.state);
      if (k == XK_F9) break;
    } else if (e.type == GenericEvent && XGetEventData(d, &e.xcookie)) {
      XIDeviceEvent *x = e.xcookie.data; double *v = x->valuators.values;
      if (e.xcookie.evtype == XI_Motion) for (int i = 0; i < x->valuators.mask_len * 8; i++) if (XIMaskIsSet(x->valuators.mask, i)) {
        if (i == 2 || i == 3) { int a = i - 2; printf("# scroll %s %.3f\n", a ? "v" : "h", seen[a] ? *v - last[a] : 0); seen[a] = 1; last[a] = *v; }
        v++;
      }
      if (e.xcookie.evtype == XI_ButtonPress) printf("# xibutton %d\n", x->detail);
      XFreeEventData(d, &e.xcookie);
    } else if (e.type == MappingNotify) XRefreshKeyboardMapping(&e.xmapping);
    fflush(stdout);
  }
  printf("# failed 0\n"); return 0;
}
