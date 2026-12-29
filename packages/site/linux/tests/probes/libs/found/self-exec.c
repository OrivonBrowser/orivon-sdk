// A program that starts itself again, by argv[0] as a shell would find it and by /proc/self/exe.
#include <spawn.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
extern char **environ;
static void again (const char *how, const char *file) {
	pid_t pid; int status = -1; char *args[] = { (char *) file, "child", NULL };
	int err = posix_spawnp (&pid, file, NULL, NULL, args, environ);
	if (!err) waitpid (pid, &status, 0);
	printf ("self.%s %s %d\n", how, err ? strerror (err) : "started", err ? -1 : WEXITSTATUS (status));
}
int main (int argc, char **argv) {
	if (argc > 1) return 7;
	char exe[512]; ssize_t n = readlink ("/proc/self/exe", exe, sizeof exe - 1); exe[n < 0 ? 0 : n] = 0;
	printf ("self.argv0 %s\nself.exe %s\n", argv[0], exe);
	again ("by-argv0", argv[0]);
	if (n > 0) again ("by-proc", exe);
	return 0;
}
