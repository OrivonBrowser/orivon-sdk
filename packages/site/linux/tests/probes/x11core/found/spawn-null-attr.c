// posix_spawn with no attributes, as most programs call it, reads the attributes at address 0. With ORIVON_NULL_CHECKS=1
// it ends by SIGSEGV; without, whatever a stray write left there is taken for flags. Linux prints "spawned".
#include <spawn.h>
#include <stdio.h>
#include <sys/wait.h>
extern char **environ;
int main(void) {
  pid_t child;
  char *args[] = { "sh", "-c", "exit 0", 0 };
  int failed = posix_spawn(&child, "/bin/sh", 0, 0, args, environ);
  if (!failed) waitpid(child, 0, 0);
  puts(failed ? "not spawned" : "spawned");
  return failed;
}
