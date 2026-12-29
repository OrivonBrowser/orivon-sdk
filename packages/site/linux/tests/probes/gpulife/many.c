// many <count> <word...>: that many copies of gpu.wasm on one display, one after the other, each with those words.
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

int main(int argc, char **argv) {
  int count = argc > 1 ? atoi(argv[1]) : 2;
  char *args[16] = { "gpu.wasm" };
  for (int i = 2; i < argc && i < 15; i++) args[i - 1] = argv[i];
  for (int i = 0; i < count; i++) {
    pid_t pid;
    int e = posix_spawn(&pid, "/orivon/app/gpu.wasm", 0, 0, args, environ);
    printf("spawned %d pid %d error %d\n", i + 1, e ? 0 : (int)pid, e);
    fflush(stdout);
    usleep(1500000);
  }
  puts("all spawned");
  fflush(stdout);
  int status;
  pid_t who;
  while ((who = wait(&status)) > 0) { printf("child ended %d status %d\n", (int)who, status); fflush(stdout); }
  return 0;
}
