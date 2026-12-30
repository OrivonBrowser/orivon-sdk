/* A session leader with no controlling terminal gets the terminal it opens. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <unistd.h>
#define SAY(what, r) printf("%s %s\n", what, (r) < 0 ? strerror(errno) : "ok")
int main(void) {
  int m = posix_openpt(O_RDWR); SAY("openpt", m); SAY("grantpt", grantpt(m)); SAY("unlockpt", unlockpt(m));
  char *n = ptsname(m); printf("ptsname %s\n", n ? n : "none"); fflush(stdout);
  if (!fork()) {
    SAY("setsid", setsid()); SAY("devtty-before", open("/dev/tty", O_RDWR));
    int s = open(n, O_RDWR); SAY("open-slave", s);

    SAY("devtty-after", open("/dev/tty", O_RDWR)); SAY("isatty", isatty(s) ? 0 : -1); fflush(stdout); _exit(0);
  }
  wait(0); puts("end"); return 0;
}
