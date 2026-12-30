// The ordinary X tools against a window of a known shape: this program maps two windows, then runs each command of the
// list below and prints what it says, so that the same build of the tools can be compared with Linux's run of them.
// TOOLS=<folder> names where the tools are ("" for PATH), SUFFIX what their files end with.
#include "x.h"
#include <X11/Xutil.h>
#include <spawn.h>
#include <signal.h>
#include <sys/wait.h>
extern char **environ;

static const char *commands[] = {
  "xprop -root _NET_SUPPORTING_WM_CHECK _NET_NUMBER_OF_DESKTOPS _NET_CURRENT_DESKTOP _NET_DESKTOP_VIEWPORT _NET_DESKTOP_GEOMETRY _NET_WORKAREA _NET_ACTIVE_WINDOW _NET_CLIENT_LIST _NET_CLIENT_LIST_STACKING",
  "xprop -name Zweite WM_NAME _NET_WM_NAME WM_CLASS WM_STATE WM_NORMAL_HINTS WM_PROTOCOLS _NET_FRAME_EXTENTS _NET_WM_STATE",
  "xprop -name First WM_STATE WM_NORMAL_HINTS _NET_WM_STATE _NET_FRAME_EXTENTS WM_CLASS",
  "xwininfo -root", "xwininfo -root -children", "xwininfo -name First", "xwininfo -name First -all", "xwininfo -name Zweite -stats -wm -size",
  "xlsclients", "xlsclients -l",
  "xdpyinfo -queryExtensions",
  "xrandr -q", "xrandr --listmonitors", "xrandr --verbose", "xrandr --listproviders", "xrandr --version",
  "xinput list", "xinput list --short", "xinput --version",
  "wmctrl -m", "wmctrl -d", "wmctrl -l", "wmctrl -l -G -p -x",
  "wmctrl -r First -b add,maximized_vert,maximized_horz", "xprop -name First _NET_WM_STATE",
  "wmctrl -r First -b remove,maximized_vert,maximized_horz", "wmctrl -r Zweite -b add,fullscreen", "xprop -name Zweite _NET_WM_STATE",
  "wmctrl -r Zweite -b remove,fullscreen", "wmctrl -a First", "xprop -root _NET_ACTIVE_WINDOW", 
  "xprop -name First WM_NAME _NET_WM_NAME",
  "wmctrl -r Zweite -e 0,10,20,200,150", "xwininfo -name Zweite -stats",
  "xdotool version", "xdotool search --name First", "xdotool search --class probeclass", "xdotool getactivewindow getwindowname", "xdotool getwindowfocus getwindowname",
  "xdotool search --name Zweite getwindowgeometry", "xdotool search --name Zweite windowmove 30 40 windowsize 220 160", "xdotool search --name Zweite getwindowgeometry",
  "xdotool search --name Zweite windowactivate --sync", "xdotool getactivewindow getwindowname", "xdotool mousemove 100 120", "xdotool getmouselocation",
  "xdotool search --name First windowactivate --sync key a shift+b type --delay 20 Hi!", "xdotool getmouselocation click 1",
  "xdotool get_display_geometry", "xdotool get_num_desktops", "xdotool get_desktop",
  "xdotool search --name Zweite windowminimize --sync", "xprop -name Zweite WM_STATE _NET_WM_STATE", "xdotool search --name Zweite windowmap windowactivate --sync", "xprop -name Zweite WM_STATE",
  "wmctrl -c Zweite", "xdotool sleep 1", "wmctrl -l",
  "wmctrl -r First -N Renamed", "wmctrl -l", "xprop -root _NET_CLIENT_LIST", 0
};

static Atom del;
static void pump(void) {
  while (XPending(d)) {
    XEvent e; XNextEvent(d, &e);
    if (e.type == KeyPress) { char s[16]; KeySym k; int n = XLookupString(&e.xkey, s, sizeof s - 1, &k, 0); s[n] = 0; printf("got key %s state %u '%s'\n", XKeysymToString(k), e.xkey.state, n == 1 && s[0] >= 32 ? s : ""); }
    else if (e.type == ButtonPress) printf("got button %u at %d,%d\n", e.xbutton.button, e.xbutton.x_root, e.xbutton.y_root);
    else if (e.type == ClientMessage && (Atom) e.xclient.data.l[0] == del) { printf("got WM_DELETE_WINDOW\n"); XDestroyWindow(d, e.xclient.window); XSync(d, False); }
  }
}

static Window named(const char *name, int w, int h) {
  Window win = make(0, 0, w, h, name);
  XClassHint c = { "probe", "probeclass" }; XSetClassHint(d, win, &c);
  XSetWMProtocols(d, win, &del, 1);
  XSelectInput(d, win, KeyPressMask | ButtonPressMask | StructureNotifyMask | ExposureMask);
  XMapWindow(d, win); settle();
  return win;
}

int main(void) {
  open_display(); del = A("WM_DELETE_WINDOW");
  named("First", 400, 300);
  Window two = named("Zweite", 240, 180);
  XChangeProperty(d, two, A("_NET_WM_NAME"), A("UTF8_STRING"), 8, PropModeReplace, (const unsigned char *) "Zweite", 6);
  settle();
  const char *dir = getenv("TOOLS"), *suffix = getenv("SUFFIX"); if (!dir) dir = "/orivon/app/"; if (!suffix) suffix = ".wasm";
  for (int i = 0; commands[i]; i++) {
    printf("$ %s\n", commands[i]); fflush(stdout);
    char line[512]; snprintf(line, sizeof line, "%s", commands[i]);
    char *args[32], path[256]; int n = 0;
    for (char *t = strtok(line, " "); t && n < 31; t = strtok(0, " ")) args[n++] = t;
    args[n] = 0;
    pid_t child; int failure;
    if (*dir) { snprintf(path, sizeof path, "%s%s%s", dir, args[0], suffix); args[0] = path; failure = posix_spawn(&child, path, 0, 0, args, environ); }
    else failure = posix_spawnp(&child, args[0], 0, 0, args, environ);
    if (failure) { printf("not started: %s\n", strerror(failure)); continue; }
    int status = 0, waited = 0;
    while (waitpid(child, &status, WNOHANG) == 0) { pump(); usleep(50000); if (++waited > 400) { puts("hung: killed"); kill(child, 9); waitpid(child, &status, 0); break; } }
    usleep(300000); pump();
    if (status) printf("exit status %d\n", WIFEXITED(status) ? WEXITSTATUS(status) : -WTERMSIG(status));
    fflush(stdout);
  }
  puts("# failed 0");
  return 0;
}
