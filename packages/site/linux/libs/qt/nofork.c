/* For libdbus built with a fork() sysroot and linked into a build without it: only its autolaunch and its spawning of
 * a daemon fork, and they learn that there is no such call. Kept inside libdbus-1.a, so no other program sees a fork(). */
#include <errno.h>
#include <stdio.h>
#include <sys/types.h>

pid_t fork(void) {
  static int said;
  if (!said++) fputs("fork(): not in this build; D-Bus starts no daemon by itself\n", stderr);
  errno = ENOSYS;
  return -1;
}
