// Three programs on one display: one that draws with OpenGL ES, one with Vulkan, and one into shared memory.
#include <spawn.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

int main(void) {
  char *gl[] = { "gpu.wasm", "gl", "every=100", 0 }, *vk[] = { "gpu.wasm", "vk", "every=100", 0 }, *shm[] = { "anim.wasm", 0 };
  char **all[] = { shm, gl, vk };
  const char *path[] = { "/orivon/app/anim.wasm", "/orivon/app/gpu.wasm", "/orivon/app/gpu.wasm" };
  for (int i = 0; i < 3; i++) {
    pid_t pid;
    int e = posix_spawn(&pid, path[i], 0, 0, all[i], environ);
    printf("spawned %s %d\n", all[i][0], e);
    fflush(stdout);
    sleep(2);
  }
  int status;
  pid_t who;
  while ((who = wait(&status)) > 0) { printf("child ended %d status %d\n", (int)who, status); fflush(stdout); }
  return 0;
}
