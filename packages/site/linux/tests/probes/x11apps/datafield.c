/* A data field of Motif that loses the selection to another window. Linked with libXm whole, it must print "ok", as on
 * Linux: -Wl,--whole-archive -lXm -Wl,--no-whole-archive -lXaw7 -lXt -lXmu -lXext -lX11 -lm -lfontconfig -lfreetype -lexpat -lz
 * -Wl,--allow-multiple-definition. */
#include <Xm/Xm.h>
#include <Xm/RowColumn.h>
#include <Xm/DataF.h>
#include <X11/Xatom.h>
#include <stdio.h>
#include <stdlib.h>
static Widget a, b;
static int lost;
static void losing(Widget w, XtPointer data, XtPointer call) {
    (void) w; (void) data; (void) call;
    lost++;
}
static void done(XtPointer data, XtIntervalId *id) {
    (void) data; (void) id;
    puts(lost ? "ok" : "not ok types-datafield the selection was never lost");
    exit(0);
}
/* The selection goes to another window, as it does when another program takes it. */
static void take(XtPointer data, XtIntervalId *id) {
    XtAppContext app = XtWidgetToApplicationContext(a);
    (void) data; (void) id;
    XSetSelectionOwner(XtDisplay(a), XA_PRIMARY, XtWindow(XtParent(a)), CurrentTime);
    XFlush(XtDisplay(a));
    XtAppAddTimeOut(app, 500, done, NULL);
}
static void go(XtPointer data, XtIntervalId *id) {
    (void) data; (void) id;
    XmDataFieldSetSelection(a, 0, 3, CurrentTime);
    XmDataFieldSetSelection(b, 0, 3, CurrentTime);
    XmDataFieldSetSelection(a, 0, 3, CurrentTime);
    XtAppAddTimeOut(XtWidgetToApplicationContext(a), 500, take, NULL);
}
int main(int argc, char **argv) {
    XtAppContext app;
    Widget top = XtAppInitialize(&app, "Datafield", NULL, 0, &argc, argv, NULL, NULL, 0);
    Widget box = XtVaCreateManagedWidget("box", xmRowColumnWidgetClass, top, NULL);
    a = XmCreateDataField(box, "a", NULL, 0);
    b = XmCreateDataField(box, "b", NULL, 0);
    XtVaSetValues(a, XmNvalue, "first", NULL);
    XtVaSetValues(b, XmNvalue, "second", NULL);
    XtManageChild(a);
    XtManageChild(b);
    XtAddCallback(a, XmNlosePrimaryCallback, losing, NULL);
    XtRealizeWidget(top);
    XtAppAddTimeOut(app, 1500, go, NULL);
    XtAppMainLoop(app);
    return 0;
}
