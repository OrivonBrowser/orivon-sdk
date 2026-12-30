/* A program that forks before it has a context, and after. Linux is the judge. Needs the build that can fork. */
#include <sys/wait.h>
#include <unistd.h>
#include "common.h"
#include "check.h"

static int draws(void) {
    unsigned got = 0;
    glClearColor(1, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT); glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
    return got == 0xff0000ffu && !glGetError();
}
static int waited(pid_t pid) { int status = -1; waitpid(pid, &status, 0); return WIFEXITED(status) ? WEXITSTATUS(status) : -1; }

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    pid_t pid = fork();
    if (pid == 0) { start(3); _exit(draws() ? 0 : 1); }
    int child = waited(pid);
    CHECK("fork.before-context.child", child == 0, "status %d", child);
    start(3);
    CHECK("fork.before-context.parent", draws(), "cannot draw");
    pid = fork();
    if (pid == 0) _exit(0);
    child = waited(pid);
    CHECK("fork.after-context.child-leaves", child == 0 && draws(), "status %d", child);
    pid = fork();
    if (pid == 0) { execl("/no/such", "x", NULL); _exit(7); }
    child = waited(pid);
    CHECK("fork.after-context.failed-exec", child == 7 && draws(), "status %d", child);
    printf("end\n");
    return 0;
}
