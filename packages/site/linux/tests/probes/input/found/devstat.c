#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  const char *p[] = { "/dev", "/dev/null", "/dev/shm", "/dev/input", "/dev/input/event0" };
  printf ("ready\n");
  for (int round = 0; round < 3; round++) {
    for (int i = 0; i < 5; i++) {
      struct stat s; int r = stat (p[i], &s); int e = errno;
      printf ("stat %s %d %s mode %o\n", p[i], r, r ? strerror (e) : "", r ? 0 : s.st_mode);
    }
    sleep (3);
  }
  sleep (20);
}
