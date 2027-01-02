// prompt.c <rounds> [terminal|pipe]: how long a shell takes to say its first word, asked again and again as a terminal asks it:
// a pseudo terminal, a fork, and the shell put in the child's place. With `pipe`, a command's answer through a pipe.
// Says the median and the worst, and each round over a second.
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pty.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static int order(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return x < y ? -1 : x > y;
}

// Reads until `wanted` was read; the time that took, or -1 after ten seconds.
static double until(int from, const char *wanted, double began) {
  char seen[4096];
  size_t have = 0;
  while (have < sizeof seen - 1) {
    struct pollfd one = { .fd = from, .events = POLLIN };
    int left = (int)(began + 10000 - now());
    if (left <= 0 || poll(&one, 1, left) == 0) return -1;
    ssize_t got = read(from, seen + have, sizeof seen - 1 - have);
    if (got <= 0) return -1;
    have += (size_t)got;
    seen[have] = 0;
    if (strstr(seen, wanted) != NULL) return now() - began;
  }
  return -1;
}

static double terminal(void) {
  int master;
  double began = now();
  pid_t child = forkpty(&master, NULL, NULL, NULL);
  if (child < 0) return -1;
  if (child == 0) {
    setenv("PS1", "ready> ", 1);
    execl("/bin/sh", "sh", (char *)NULL);
    _exit(127);
  }
  double took = until(master, "ready> ", began);
  int status = 0;
  if (took >= 0) {
    if (write(master, "exit 3\r", 7) != 7) took = -1;
    waitpid(child, &status, 0);
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 3) took = -1;
  } else {
    kill(child, SIGKILL);
    waitpid(child, &status, 0);
  }
  close(master);
  return took;
}

static double piped(void) {
  int ends[2];
  if (pipe(ends) != 0) return -1;
  double began = now();
  pid_t child = fork();
  if (child < 0) return -1;
  if (child == 0) {
    dup2(ends[1], 1);
    close(ends[0]);
    close(ends[1]);
    execl("/bin/sh", "sh", "-c", "echo $((6*7))", (char *)NULL);
    _exit(127);
  }
  close(ends[1]);
  double took = until(ends[0], "42", began);
  if (took < 0) kill(child, SIGKILL);
  waitpid(child, NULL, 0);
  close(ends[0]);
  return took;
}

int main(int argc, char **argv) {
  int rounds = argc > 1 ? atoi(argv[1]) : 200;
  int pipes = argc > 2 && strcmp(argv[2], "pipe") == 0;
  double *times = calloc((size_t)rounds, sizeof *times);
  int never = 0, late = 0, kept = 0;
  for (int i = 0; i < rounds; i++) {
    double took = pipes ? piped() : terminal();
    if (took < 0) { never++; printf("round %d: never\n", i); }
    else {
      times[kept++] = took;
      if (took > 1000) { late++; printf("round %d: %.0f ms\n", i, took); }
    }
    fflush(stdout);
  }
  qsort(times, (size_t)kept, sizeof *times, order);
  printf("%s prompt: %d rounds, median %.1f ms, worst %.1f ms, %d over a second, %d never\n", never + late == 0 ? "ok" : "not ok",
    rounds, kept > 0 ? times[kept / 2] : 0, kept > 0 ? times[kept - 1] : 0, late, never);
  free(times);
  return never + late != 0;
}
