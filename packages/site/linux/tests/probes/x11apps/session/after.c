// after.c: what xterm starts in the session probe: an editor, then the file it saved, shown, until Enter.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <unistd.h>
int main (int argc, char **argv) {
  if (argc < 3) return 2;
  pid_t child = fork();
  if (child == 0) { execl(argv[1], argv[1], argv[2], (char *) NULL); perror("exec"); _exit(127); }
  int status = 0; waitpid(child, &status, 0);
  struct winsize w = { 0 }; ioctl(0, TIOCGWINSZ, &w);
  printf("editor ended %d, terminal %dx%d, TERM=%s\n", WEXITSTATUS(status), w.ws_col, w.ws_row, getenv("TERM"));
  FILE *f = fopen(argv[2], "r"); char line[256];
  while (f && fgets(line, sizeof line, f)) printf("saved: %s", line);
  if (!f) printf("no file\n");
  fflush(stdout); getchar(); return 0;
}
