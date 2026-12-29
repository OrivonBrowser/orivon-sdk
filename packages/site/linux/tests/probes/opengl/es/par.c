/* Two programs drawing at once, each with contexts and a colour of its own. Linux is the judge. Needs the build that can
 * fork. */
#include <sys/wait.h>
#include <unistd.h>
#include "common.h"
#include "check.h"

static int rounds(unsigned want, float r, float g) {
    start(3);
    int bad = 0;
    for (int i = 0; i < 300; i++) {
        unsigned got = 0;
        glClearColor(r, g, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
        if (i % 3 == 0) usleep(1000);
        glReadPixels(5, 5, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
        if (got != want) bad++;
    }
    return bad + (glGetError() != 0);
}

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    pid_t pid[3];
    for (int k = 0; k < 3; k++) if (!(pid[k] = fork())) _exit(rounds(k == 0 ? 0xff0000ffu : k == 1 ? 0xff00ff00u : 0xff00ffffu, k != 1, k != 0) ? 1 : 0);
    int bad = 0;
    for (int k = 0; k < 3; k++) { int status = -1; waitpid(pid[k], &status, 0); bad += !WIFEXITED(status) || WEXITSTATUS(status); }
    CHECK("programs.at-once", !bad, "%d of 3 saw another's picture or failed", bad);
    printf("end\n");
    return 0;
}
