#include <X11/Xft/Xft.h>
int main(void) { Display *d = XOpenDisplay(0); if (!d) return 1; XftFont *f = XftFontOpenName(d, 0, "monospace-12"); return !f; }
