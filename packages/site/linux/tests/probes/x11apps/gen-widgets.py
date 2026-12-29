# gen-widgets.py <include folder> <athena|motif> > widgets.c : every widget class the headers declare, made, realized and
# measured one at a time. The program prints `begin <class>` then `w <class> <width>x<height> <mapped>`; Linux is the judge.
import pathlib, re, sys
inc, kit = pathlib.Path(sys.argv[1]), sys.argv[2]
dirs = {'athena': inc / 'X11/Xaw', 'motif': inc / 'Xm'}
found = {}
for h in sorted(dirs[kit].glob('*.h')):
    for name in re.findall(r'^\s*(?:extern|externalref)\s+WidgetClass\s+(\w+WidgetClass)\b', h.read_text(errors='replace'), re.M):
        found.setdefault(name, h.name)
# Classes that stand for another, that cannot be made by themselves, or need the X Print extension.
skip = {'templateWidgetClass', 'asciiDiskWidgetClass', 'asciiStringWidgetClass', 'xmPrintShellWidgetClass', 'xmSlideContextWidgetClass', 'xmDragOverShellWidgetClass', 'textWidgetClass'}
classes = sorted(c for c in found if c not in skip)
shells = re.compile(r'Shell|simpleMenu|tipWidget')
print('#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n#include <X11/Intrinsic.h>\n#include <X11/StringDefs.h>\n#include <X11/Shell.h>')
if kit == 'motif':
    print('#include <Xm/Xm.h>')
for h in sorted({found[c] for c in classes}):
    print(f'#include <{"Xm" if kit == "motif" else "X11/Xaw"}/{h}>')
print('static struct { const char *name; WidgetClass *wc; int shell; } all[] = {')
for c in classes:
    print(f'  {{"{c[:-11]}", (WidgetClass *)&{c}, {int(bool(shells.search(c)))}}},')
print('};')
print(r'''static XtAppContext app;
static void quit(XtPointer d, XtIntervalId *id) { exit(0); }
int main(int argc, char **argv) {
  Widget top = XtVaAppInitialize(&app, "Widgets", 0, 0, &argc, argv, 0, (char *)0);
  int n = sizeof all / sizeof *all;
  if (argc > 1 && !strcmp(argv[1], "list")) { for (int i = 0; i < n; i++) puts(all[i].name); return 0; }
  int from = argc > 1 ? atoi(argv[1]) : 0, to = argc > 2 ? atoi(argv[2]) : n;
  XtSetMappedWhenManaged(top, False);
  XtVaSetValues(top, XtNwidth, 400, XtNheight, 300, (char *)0);
  XtRealizeWidget(top);
  for (int i = from; i < to && i < n; i++) {
    printf("begin %s\n", all[i].name); fflush(stdout);
    Widget w, holder = 0;
    if (all[i].shell) { Arg a[2]; XtSetArg(a[0], XtNwidth, 100); XtSetArg(a[1], XtNheight, 80); w = XtCreatePopupShell(all[i].name, *all[i].wc, top, a, 2); }
    else {
      holder = XtVaAppCreateShell("h", "Widgets", applicationShellWidgetClass, XtDisplay(top), XtNwidth, 200, XtNheight, 150, (char *)0);
      Arg a[2]; XtSetArg(a[0], XtNwidth, 100); XtSetArg(a[1], XtNheight, 80);
      /* a Viewport with no size refuses to be made */
      w = XtCreateManagedWidget(all[i].name, *all[i].wc, holder, a, strcmp(all[i].name, "viewport") ? 0 : 2);
      XtRealizeWidget(holder);
    }
    XSync(XtDisplay(top), False);
    Dimension width = 0, height = 0;
    XtVaGetValues(w, XtNwidth, &width, XtNheight, &height, (char *)0);
    XtWidgetGeometry want; memset(&want, 0, sizeof want); XtQueryGeometry(w, 0, &want);
    printf("w %s %ux%u want %ux%u %d\n", all[i].name, width, height, want.width, want.height, holder ? XtIsRealized(w) : 1); fflush(stdout);
    XtDestroyWidget(holder ? holder : w);
    XSync(XtDisplay(top), False);
    while (XtAppPending(app)) XtAppProcessEvent(app, XtIMAll);
    printf("gone %s\n", all[i].name); fflush(stdout);
  }
  puts("end");
  return 0;
}''')
