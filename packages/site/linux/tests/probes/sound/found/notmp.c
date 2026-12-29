// A site with no files of its own has no file system at all: stat("/tmp") and open() anywhere say "Permission denied",
// and tmpfile() answers as if it had worked with errno 13. Linux has /tmp for every program.
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>

static void at(const char *path) {
  struct stat st;
  errno = 0;
  int r = stat(path, &st);
  printf("stat %s: %s\n", path, r ? strerror(errno) : "ok");
}

int main(void) {
  at("/tmp");
  at("/dev/shm");
  int fd = open("/tmp/x", O_CREAT | O_WRONLY, 0600);
  printf("create /tmp/x: %s\n", fd < 0 ? strerror(errno) : "ok");
  puts("# done");
  return 0;
}
