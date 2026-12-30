#include <X11/Xlib.h>
#include <X11/Xatom.h>
#include <stdio.h>
static void one(Display *d, const char *p) { XFontStruct *f = XLoadQueryFont(d, p); if (!f) { printf("font %s none\n", p); return; }
  unsigned long v = 0; char *n = XGetFontProperty(f, XA_FONT, &v) ? XGetAtomName(d, v) : "?"; printf("font %s w%d %s\n", p, XTextWidth(f, "label", 5), n); }
int main(void) { Display *d = XOpenDisplay(0); if (!d) return 1; int n = 0; char **l = XListFonts(d, "*", 2000, &n); printf("fonts %d\n", n);
  one(d, "fixed"); one(d, "-*-*-*-R-*-*-*-120-*-*-*-*-ISO8859-1"); one(d, "-*-helvetica-medium-r-*-*-12-*-*-*-*-*-*-*"); one(d, "-*-courier-medium-r-*-*-12-*-*-*-*-*-*-*"); one(d, "-*-times-medium-r-*-*-14-*-*-*-*-*-*-*"); one(d, "cursor"); one(d, "9x15"); one(d, "6x13"); one(d,"variable"); puts("end"); return 0; }
