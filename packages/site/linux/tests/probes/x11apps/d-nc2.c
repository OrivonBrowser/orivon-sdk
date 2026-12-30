#include <ncursesw/curses.h>
#include <ncursesw/term.h>
int main(void) { initscr(); addstr("x"); refresh(); endwin(); return 0; }
