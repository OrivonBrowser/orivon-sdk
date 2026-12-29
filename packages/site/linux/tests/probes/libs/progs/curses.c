// pkgs:
// libs: -lncursesw
/* ncurses named alone on the link line, as a Makefile writes it. */
#include <curses.h>
#include <term.h>
#include <unistd.h>
#include "p.h"
int main (void) {
	int err = 0; int ok = setupterm ("xterm-256color", 1, &err) == OK;
	P ("curses.setupterm", "%d %d", ok, ok ? tigetnum ("colors") : -1);
	P ("curses.cup", "%d", ok ? (int) strlen (tiparm (tigetstr ("cup"), 4, 7)) : -1);
	SCREEN *s = newterm ("xterm", fopen ("/dev/null", "w"), stdin); P ("curses.newterm", "%d", s != NULL);
	if (s) { WINDOW *w = newwin (5, 20, 0, 0); mvwaddstr (w, 1, 1, "h\xc3\xa9llo"); char b[32] = ""; mvwinnstr (w, 1, 1, b, 6); P ("curses.window", "%s", b); box (w, 0, 0); P ("curses.box", "%d", (mvwinch (w, 0, 0) & A_CHARTEXT) != ' '); endwin (); }
	P ("end.curses", "ok"); return 0;
}
