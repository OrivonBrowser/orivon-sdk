#include <curses.h>
int main(void) { initscr(); addstr("x"); refresh(); endwin(); return 0; }
