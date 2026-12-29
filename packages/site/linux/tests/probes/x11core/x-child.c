// A program that speaks no X11 starts one that does (as a terminal does when a person types a command): on a Linux
// desktop the child finds the display. Build with the plain compiler; serve xlsclients.wasm (tools.sh) beside it.
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
extern char **environ;
int main(void) {
  printf("DISPLAY=%s\n", getenv("DISPLAY") ? getenv("DISPLAY") : "(unset)");
  char *args[] = { "/orivon/app/xlsclients.wasm", "-l", 0 };
  pid_t child; int status = 0, failed = posix_spawn(&child, args[0], 0, 0, args, environ);
  if (!failed) waitpid(child, &status, 0);
  printf("# child %s status %d\n", failed ? strerror(failed) : "ran", WEXITSTATUS(status));
  return 0;
}
