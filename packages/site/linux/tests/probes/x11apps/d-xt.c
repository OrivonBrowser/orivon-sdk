#include <X11/Intrinsic.h>
int main(int argc, char **argv) { XtAppContext app; Widget top = XtVaAppInitialize(&app, "T", 0, 0, &argc, argv, 0, (char *)0); return !top; }
