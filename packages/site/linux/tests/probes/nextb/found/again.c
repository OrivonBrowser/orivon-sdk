// A program that starts itself again by argv[0], as GLib's test subprocesses and re-exec do.
#include <spawn.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/wait.h>
extern char **environ;
static void again(const char *how, char *self, int searched) {
  char *args[] = { self, "child", 0 };
  pid_t pid; int status = 0;
  int failed = searched ? posix_spawnp(&pid, self, 0, 0, args, environ) : posix_spawn(&pid, self, 0, 0, args, environ);
  if (!failed) waitpid(pid, &status, 0);
  printf("%s %s: %s\n", failed || WEXITSTATUS(status) != 7 ? "not ok" : "ok", how, failed ? strerror(failed) : "ran");
}
int main(int argc, char **argv) {
  setvbuf(stdout, 0, _IOLBF, 0);
  if (argc > 1) return 7;
  printf("argv0 %s\n", argv[0]);
  again("respawn-by-path", argv[0], 0);
  again("respawn-searched", argv[0], 1);
  again("proc-self-exe", "/proc/self/exe", 0);
  puts("END");
  return 0;
}
