#include <Xm/Xm.h>
#include <Xm/PushB.h>
#include <Xm/FileSB.h>
#include <Xm/Text.h>
int main(int argc, char **argv) { XtAppContext app; Widget top = XtVaAppInitialize(&app, "T", 0, 0, &argc, argv, 0, (char *)0);
  XmCreatePushButton(top, "p", 0, 0); XmCreateFileSelectionDialog(top, "f", 0, 0); XmCreateText(top, "t", 0, 0); return !top; }
