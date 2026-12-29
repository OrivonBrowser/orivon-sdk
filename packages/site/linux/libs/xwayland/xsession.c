/* xsession [program [argument]...]: runs a program with an X display. It listens on the display's socket, and starts Xwayland
 * rootless, as a program of the same family, when somebody first connects. Xwayland's window manager is the display's: the
 * connection to $ORIVON_XWM is handed to Xwayland as -wm. When the program ends, Xwayland is ended and the status is the
 * program's. Nothing runs while nothing happens. Without a program it serves until Xwayland ends. */
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

/* ":0" but where a machine has one already. */
static char display[8] = ":0", path[40];

static int woken[2];
static void wake (int signal) { (void) signal; int saved = errno; (void) !write(woken[1], "", 1); errno = saved; }

static int local (const char *path, int serve)
{
    struct sockaddr_un at = { .sun_family = AF_UNIX };
    int fd = socket(AF_UNIX, SOCK_STREAM, 0);

    if (fd < 0 || strlen(path) >= sizeof at.sun_path) return -1;
    strcpy(at.sun_path, path);
    if (serve) {
        unlink(path);
        if (bind(fd, (struct sockaddr *) &at, sizeof at) == 0 && listen(fd, 32) == 0) return fd;
    } else if (connect(fd, (struct sockaddr *) &at, sizeof at) == 0) return fd;
    close(fd);
    return -1;
}

/* A descriptor the child may keep, under a number above the standard ones. */
static int above (int fd)
{
    int high = fcntl(fd, F_DUPFD, 10);
    if (high >= 0) close(fd);
    return high < 0 ? fd : high;
}

static pid_t start_server (int listening)
{
    const char *manager = getenv("ORIVON_XWM"), *program = getenv("ORIVON_XWAYLAND"), *extra = getenv("ORIVON_XWAYLAND_ARGS");
    char heard[16], wm[16], *arguments = strdup(extra ? extra : ""), *word, *rest = NULL;
    char *argv[32] = { "Xwayland", display, "-rootless", "-nolisten", "unix", "-nolisten", "local", "-nolock", "-listenfd", heard };
    int count = 10, handed;
    pid_t pid;

    handed = local(manager ? manager : "/run/user/1000/orivon-xwm", 0);
    if (handed < 0) {
        perror("xsession: the display's window manager does not answer; X programs cannot open");
        return -1;
    }
    handed = above(handed);
    snprintf(heard, sizeof heard, "%d", listening);
    snprintf(wm, sizeof wm, "%d", handed);
    argv[count++] = "-wm";
    argv[count++] = wm;
    for (word = strtok_r(arguments, " ", &rest); word && count < 31; word = strtok_r(NULL, " ", &rest)) argv[count++] = word;
    argv[count] = NULL;
    if (posix_spawnp(&pid, program ? program : "Xwayland", NULL, NULL, argv, environ) != 0) {
        fprintf(stderr, "xsession: Xwayland does not start\n");
        pid = -1;
    }
    close(handed);
    free(arguments);
    return pid;
}

int main (int argc, char **argv)
{
    struct sigaction on_child = { .sa_handler = wake, .sa_flags = SA_RESTART | SA_NOCLDSTOP };
    pid_t program = -1, server = -1, ended;
    int listening, status = 0, code = 0;

    const char *number = getenv("ORIVON_X_DISPLAY");

    snprintf(display, sizeof display, ":%d", number ? atoi(number) % 1000 : 0);
    snprintf(path, sizeof path, "/tmp/.X11-unix/X%s", display + 1);
    mkdir("/tmp/.X11-unix", 01777);
    listening = local(path, 1);
    if (listening < 0) { perror("xsession: the X socket"); return 1; }
    listening = above(listening);
    setenv("DISPLAY", display, 1);
    if (pipe(woken) != 0) { perror("xsession: pipe"); return 1; }
    fcntl(woken[0], F_SETFD, FD_CLOEXEC);
    fcntl(woken[1], F_SETFD, FD_CLOEXEC);
    fcntl(woken[1], F_SETFL, O_NONBLOCK);
    sigaction(SIGCHLD, &on_child, NULL);
    if (argc > 1) {
        fcntl(listening, F_SETFD, FD_CLOEXEC);
        int failed = posix_spawnp(&program, argv[1], NULL, NULL, argv + 1, environ);
        if (failed) { fprintf(stderr, "xsession: %s: %s\n", argv[1], strerror(failed)); return 127; }
        fcntl(listening, F_SETFD, 0);
    }
    for (;;) {
        struct pollfd at[2] = { { woken[0], POLLIN, 0 }, { listening, POLLIN, 0 } };
        char drained[16];

        /* The listening socket is watched until the server has it. */
        if (poll(at, server < 0 ? 2 : 1, -1) < 0 && errno != EINTR) { perror("xsession: poll"); return 1; }
        if (server < 0 && (at[1].revents & POLLIN)) {
            server = start_server(listening);
            if (server < 0) { code = 1; break; }
        }
        if (!(at[0].revents & POLLIN)) continue;
        (void) !read(woken[0], drained, sizeof drained);
        while ((ended = waitpid(-1, &status, WNOHANG)) > 0) {
            code = WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
            if (ended == program) goto done;
            if (ended == server) {
                if (program < 0) goto done;
                fprintf(stderr, "xsession: Xwayland ended (status %d)\n", code);
                server = -1;
            }
        }
    }
done:
    if (server > 0 && ended != server) { kill(server, SIGTERM); waitpid(server, NULL, 0); }
    else if (program > 0 && ended != program) kill(program, SIGTERM);
    unlink(path);
    return code;
}
