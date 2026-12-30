/* A program that names the vendor shell and uses Athena, with -lXt first on its line: the two vendor shells must not clash. */
#include <X11/Intrinsic.h>
#include <X11/Shell.h>
extern WidgetClass vendorShellWidgetClass;
#include <X11/Xaw/XawInit.h>
#include <X11/Xaw/AsciiText.h>
int main(int argc, char **argv) { XtAppContext app; Widget top = XtVaAppInitialize(&app, "T", 0, 0, &argc, argv, 0, (char *)0);
  XawInitializeWidgetSet(); XtVaCreateManagedWidget("t", asciiTextWidgetClass, top, (char *)0); XtVaCreatePopupShell("v", vendorShellWidgetClass, top, (char *)0); return !vendorShellWidgetClass; }
