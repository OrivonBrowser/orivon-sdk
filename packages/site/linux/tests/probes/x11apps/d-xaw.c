#include <X11/Intrinsic.h>
#include <X11/Xaw/Command.h>
#include <X11/Xaw/AsciiText.h>
int main(int argc, char **argv) { XtAppContext app; Widget top = XtVaAppInitialize(&app, "T", 0, 0, &argc, argv, 0, (char *)0);
  XtVaCreateManagedWidget("c", commandWidgetClass, top, (char *)0); XtVaCreateManagedWidget("t", asciiTextWidgetClass, top, (char *)0); return !top; }
