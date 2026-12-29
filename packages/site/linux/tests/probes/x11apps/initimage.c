/* Tk declares the private _XInitImageFuncPtrs as returning int; libX11 1.8.7 defines it void. Linux runs it; WebAssembly
   traps on such a call (wasm-ld: function signature mismatch), so libs/patches/libX11 says int. With -lX11 it prints "ok". */
#include <X11/Xlib.h>
#include <stdio.h>
extern int _XInitImageFuncPtrs(XImage *image);
int main(void) { static XImage im; im.bits_per_pixel = 32; im.depth = 24; im.format = ZPixmap; _XInitImageFuncPtrs(&im); puts("ok"); return 0; }
