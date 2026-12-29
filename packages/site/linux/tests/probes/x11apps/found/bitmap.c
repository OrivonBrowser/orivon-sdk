/* A bitmap of xbitmaps named at run time is found, as in /usr/include/X11/bitmaps: -lXmu -lXt -lX11. It prints "ok". */
#include <X11/Intrinsic.h>
#include <X11/Xmu/Drawing.h>
#include <stdio.h>
int main(int argc, char **argv) {
    XtAppContext app;
    Widget top = XtAppInitialize(&app, "Bitmap", NULL, 0, &argc, argv, NULL, NULL, 0);
    int width = 0, height = 0, x, y;
    Pixmap found = XmuLocateBitmapFile(XtScreen(top), "flagup", NULL, 0, &width, &height, &x, &y);
    puts(found != None && width == 48 && height == 48 ? "ok" : "not ok bitmap-path flagup was not found");
    return 0;
}
