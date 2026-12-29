/* A Motif program that names the vendor shell, with -lXt first on its line. */
#include <X11/Intrinsic.h>
#include <X11/Shell.h>
#include <Xm/Xm.h>
#include <Xm/PushB.h>
int main(int argc, char **argv) { XtAppContext app; Widget top = XtVaAppInitialize(&app, "T", 0, 0, &argc, argv, 0, (char *)0);
  XmCreatePushButton(top, "p", 0, 0); XtVaCreatePopupShell("v", vendorShellWidgetClass, top, (char *)0); return !vendorShellWidgetClass; }
