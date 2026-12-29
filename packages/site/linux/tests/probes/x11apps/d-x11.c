#include <X11/Xlib.h>
int main(void) { Display *d = XOpenDisplay(0); if (d) XCloseDisplay(d); return d == 0; }
