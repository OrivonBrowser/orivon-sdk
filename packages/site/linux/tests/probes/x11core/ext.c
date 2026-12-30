// The extensions a toolkit leans on, each used and its result read back: MIT-SHM, RENDER, SHAPE, XFIXES, DAMAGE, Composite.
#include "x.h"
#include <sys/shm.h>
#include <X11/extensions/XShm.h>
#include <X11/extensions/Xrender.h>
#include <X11/extensions/shape.h>
#include <X11/extensions/Xfixes.h>
#include <X11/extensions/Xdamage.h>
#include <X11/extensions/Xcomposite.h>

static unsigned long pixel(Drawable w, int x, int y) {
  XImage *i = XGetImage(d, w, x, y, 1, 1, AllPlanes, ZPixmap);
  if (!i) return 0xdead; unsigned long p = XGetPixel(i, 0, 0) & 0xffffff; XDestroyImage(i); return p;
}

int main(void) {
  open_display();
  Window w = make(0, 0, 200, 100, "ext"); XMapWindow(d, w); settle_ms(1800);
  int scr = DefaultScreen(d); GC gc = XCreateGC(d, w, 0, 0);
  int ev, er, major, minor;

  if (XShmQueryExtension(d)) {
    XShmSegmentInfo s; XImage *i = XShmCreateImage(d, DefaultVisual(d, scr), 24, ZPixmap, 0, &s, 300, 200);
    s.shmid = shmget(IPC_PRIVATE, i->bytes_per_line * i->height, IPC_CREAT | 0600);
    s.shmaddr = i->data = shmat(s.shmid, 0, 0); s.readOnly = False;
    badError = 0; int attached = s.shmaddr != (char *) -1 && XShmAttach(d, &s); XSync(d, False);
    ok(attached && !badError, "ext.shm-attach", "shmid %d error %d", s.shmid, badError);
    if (attached && !badError) {
      for (int y = 0; y < 200; y++) for (int x = 0; x < 300; x++) XPutPixel(i, x, y, 0x123456);
      XShmPutImage(d, w, gc, i, 0, 0, 0, 0, 300, 200, False); XSync(d, False);
      ok(pixel(w, 5, 5) == 0x123456, "ext.shm-put", "read %06lx", pixel(w, 5, 5));
      XSetForeground(d, gc, 0xabcdef); XFillRectangle(d, w, gc, 0, 0, 300, 200);
      int got = XShmGetImage(d, w, i, 0, 0, AllPlanes);
      ok(got && (XGetPixel(i, 7, 7) & 0xffffff) == 0xabcdef, "ext.shm-get", "read %06lx", (unsigned long) XGetPixel(i, 7, 7) & 0xffffff);
      XShmDetach(d, &s);
    }
  } else ok(0, "ext.shm-attach", "no MIT-SHM");

  if (XRenderQueryExtension(d, &ev, &er)) {
    XRenderPictFormat *f = XRenderFindVisualFormat(d, DefaultVisual(d, scr));
    Picture p = XRenderCreatePicture(d, w, f, 0, 0);
    XRenderColor c = { 0, 0xffff, 0, 0xffff }; XRenderFillRectangle(d, PictOpSrc, p, &c, 0, 0, 50, 50);
    ok(pixel(w, 10, 10) == 0x00ff00, "ext.render-fill", "%06lx", pixel(w, 10, 10));
  } else ok(0, "ext.render-fill", "no RENDER");

  if (XShapeQueryExtension(d, &ev, &er)) {
    XRectangle r = { 0, 0, 100, 100 };
    XShapeCombineRectangles(d, w, ShapeBounding, 0, 0, &r, 1, ShapeSet, Unsorted); XSync(d, False);
    int count, order; XRectangle *got = XShapeGetRectangles(d, w, ShapeBounding, &count, &order);
    ok(count == 1 && got[0].width == 100, "ext.shape-set", "%d rects", count);
    XShapeCombineMask(d, w, ShapeBounding, 0, 0, None, ShapeSet);
  } else ok(0, "ext.shape-set", "no SHAPE");

  if (XDamageQueryExtension(d, &ev, &er)) {
    Damage dm = XDamageCreate(d, w, XDamageReportRawRectangles); XSync(d, False);
    XFillRectangle(d, w, gc, 1, 1, 5, 5); XSync(d, False);
    XEvent e; int n = 0; while (XPending(d)) { XNextEvent(d, &e); if (e.type == ev + XDamageNotify) n++; }
    ok(n > 0, "ext.damage-notify", "none"); XDamageDestroy(d, dm);
  } else ok(0, "ext.damage-notify", "no DAMAGE");

  if (XCompositeQueryExtension(d, &ev, &er) && XCompositeQueryVersion(d, &major, &minor)) {
    Pixmap pm = XCompositeNameWindowPixmap(d, w); badError = 0; XSync(d, False);
    ok(!badError && pixel(pm, 3, 3) == pixel(w, 3, 3), "ext.composite-name-pixmap", "error %d", badError);
  } else ok(0, "ext.composite-name-pixmap", "no Composite");

  if (XFixesQueryExtension(d, &ev, &er)) {
    XserverRegion rg = XFixesCreateRegion(d, 0, 0); XFixesSetWindowShapeRegion(d, w, ShapeInput, 0, 0, rg);
    XFixesDestroyRegion(d, rg); badError = 0; XSync(d, False);
    ok(!badError, "ext.xfixes-region", "error %d", badError);
    XFixesHideCursor(d, w); XFixesShowCursor(d, w); XSync(d, False);
    XFixesCursorImage *ci = XFixesGetCursorImage(d);
    ok(ci != 0, "ext.xfixes-cursor-image", "none");
  } else ok(0, "ext.xfixes-region", "no XFIXES");
  printf("# failed %d\n", failed);
  return 0;
}
