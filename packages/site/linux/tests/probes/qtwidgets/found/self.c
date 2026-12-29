// /proc/self/exe and argv[0]: Linux answers a path a program can start itself by.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <spawn.h>
#include <sys/wait.h>
#include <sys/stat.h>
extern char **environ;
int main (int argc, char **argv) {
  char b[512]; ssize_t n = readlink("/proc/self/exe", b, sizeof b - 1);
  if (n >= 0) b[n] = 0; else strcpy(b, strerror(errno));
  struct stat st; printf("argv0=%s exe=%s(%zd) PATH=%s argv0_exists=%d\n", argv[0], b, n, getenv("PATH"), stat(argv[0], &st) == 0);
  if (argc == 1) { pid_t p; char *a[] = { argv[0], "child", 0 }; int r = posix_spawnp(&p, argv[0], 0, 0, a, environ); printf("spawn=%d %s\n", r, strerror(r)); if (!r) { int s; waitpid(p, &s, 0); printf("status=%d\n", s); } }
  return 0;
}
