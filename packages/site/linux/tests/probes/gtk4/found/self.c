/* A program that starts itself again, as GLib's subprocess tests and many programs do: by argv[0] looked up in PATH,
 * and by /proc/self/exe. */
#include <spawn.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

static void again (const char *how, const char *path, int search)
{
  char *const args[] = { (char *) path, "child", NULL };
  pid_t pid;
  int status = 0, e = search ? posix_spawnp (&pid, path, NULL, NULL, args, environ) : posix_spawn (&pid, path, NULL, NULL, args, environ);
  if (!e) waitpid (pid, &status, 0);
  printf ("%s %s %s\n", e || status ? "not ok" : "ok", how, e ? strerror (e) : "");
}

int main (int argc, char **argv)
{
  if (argc > 1 && !strcmp (argv[1], "child")) return 0;
  printf ("argv0=%s\n", argv[0]);
  again ("self:argv0", argv[0], 1);
  again ("self:proc-self-exe", "/proc/self/exe", 0);
  return 0;
}
