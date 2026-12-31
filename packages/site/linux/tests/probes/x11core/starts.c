// starts <times> <program in the page> [at once]: opens the program on an X server of its own, again and again, and ends both
// after a while of another length each time. Its site holds the program among its files, which gives it the X server.
#include <errno.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
extern char **environ;
int main(int argc, char **argv) {
  int times = argc > 1 ? atoi(argv[1]) : 10, bad = 0, lanes = argc > 3 ? atoi(argv[3]) : 1;
  const char *program = argc > 2 ? argv[2] : "/orivon/app/starts.files/i18ninput";
  posix_spawnattr_t own; posix_spawnattr_init(&own); posix_spawnattr_setflags(&own, POSIX_SPAWN_SETPGROUP); posix_spawnattr_setpgroup(&own, 0);
  srand(time(0) ^ getpid());
  for (int i = 0; i < times; i += lanes) {
    pid_t pid[8]; int wait = 700 + rand() % 2500;
    for (int k = 0; k < lanes; k++) {
      char number[8]; snprintf(number, sizeof number, "%d", 10 + k); setenv("ORIVON_X_DISPLAY", number, 1);
      char *args[] = { "xsession", (char *)program, 0 };
      if (posix_spawn(&pid[k], "/orivon/app/x11/bin/xsession", 0, &own, args, environ)) { printf("not ok spawn\n"); return 1; }
    }
    usleep(wait * 1000);
    for (int k = 0; k < lanes; k++) {
      int status = 0; pid_t done = waitpid(pid[k], &status, WNOHANG);
      if (done == pid[k]) { bad++; printf("not ok start %d ended by itself after less than %d ms, status %x\n", i + k, wait, status); }
      else { kill(-pid[k], SIGKILL); waitpid(pid[k], &status, 0); }
    }
    if (i % 10 == 0) printf("# %d\n", i);
    fflush(stdout);
  }
  printf("# done %d bad %d\n", times, bad); fflush(stdout);
  return bad != 0;
}
