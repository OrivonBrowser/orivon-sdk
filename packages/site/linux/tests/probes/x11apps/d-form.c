#include <curses.h>
#include <form.h>
#include <menu.h>
#include <panel.h>
int main(void) { initscr(); new_form(0); new_menu(0); new_panel(stdscr); endwin(); return 0; }
