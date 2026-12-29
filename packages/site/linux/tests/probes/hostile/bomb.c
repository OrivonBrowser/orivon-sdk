/* bomb fork|threads [most]: processes or threads until there are no more, each only waiting; then all are ended and one
   more is made. Linux stops at a limit with EAGAIN, and after the end of the others makes one again. */
#define _GNU_SOURCE
#include <errno.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

static void *sleeper (void *a) { for (;;) sleep (100); return NULL; }
int main (int argc, char **argv) {
  int threads = argc > 1 && !strcmp (argv[1], "threads"), most = argc > 2 ? atoi (argv[2]) : 1000, made = 0, why = 0;
  static pid_t pids[4096]; static pthread_t ids[4096];
  setvbuf (stdout, NULL, _IOLBF, 0);
  for (; made < most && made < 4096; made++) {
    if (threads) {
      pthread_attr_t a; pthread_attr_init (&a); pthread_attr_setstacksize (&a, 65536);
      if ((why = pthread_create (&ids[made], &a, sleeper, NULL))) break;
    } else {
      pid_t p = fork ();
      if (p == 0) { for (;;) sleep (100); }
      if (p < 0) { why = errno; break; }
      pids[made] = p;
    }
    if (made % 100 == 99) printf ("bomb: %d %s\n", made + 1, threads ? "threads" : "processes");
  }
  printf ("bomb %s: made %d, then %s\n", threads ? "threads" : "fork", made, why ? strerror (why) : "no more asked");
  if (!threads) {
    for (int i = 0; i < made; i++) kill (pids[i], SIGKILL);
    for (int i = 0; i < made; i++) waitpid (pids[i], NULL, 0);
    pid_t p = fork ();
    if (p == 0) _exit (0);
    printf ("bomb fork: after all ended, %s\n", p > 0 ? "one more is made" : strerror (errno));
  }
  return 0;
}
