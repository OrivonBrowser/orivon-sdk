// What a terminal is judged with: colours, styles, a box, and a line read and answered.
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/ioctl.h>
int main(void) {
  struct winsize w = {0};
  ioctl(STDOUT_FILENO, TIOCGWINSZ, &w);
  printf("\033]0;termdemo\007\033[2J\033[H");
  printf("termdemo: a program on a pseudo terminal, %d columns by %d rows\n\n", w.ws_col, w.ws_row);
  for (int i = 0; i < 8; i++) printf("\033[4%dm    \033[0m", i);
  printf("\n");
  for (int i = 0; i < 8; i++) printf("\033[10%dm    \033[0m", i);
  printf("\n\n\033[1mbold\033[0m \033[3mitalic\033[0m \033[4munderline\033[0m \033[7mreverse\033[0m \033[38;2;255;140;0mtrue colour\033[0m\n");
  printf("\xe2\x94\x8c\xe2\x94\x80\xe2\x94\x80\xe2\x94\x80\xe2\x94\x90\n\xe2\x94\x82 \xc3\xa9 \xe2\x94\x82\n\xe2\x94\x94\xe2\x94\x80\xe2\x94\x80\xe2\x94\x80\xe2\x94\x98\n\n$ ");
  fflush(stdout);
  char line[256];
  while (fgets(line, sizeof line, stdin)) {
    line[strcspn(line, "\n")] = 0;
    if (!strcmp(line, "exit")) break;
    printf("you typed: %s\n$ ", line); fflush(stdout);
  }
  return 0;
}
