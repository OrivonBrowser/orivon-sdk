/* A new file opened the ways libraries open one. */
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
static void one (const char *what, const char *path, int flags, mode_t mode) {
	errno = 0; int fd = open (path, flags, mode); printf ("%s %d %s\n", what, fd >= 0, fd >= 0 ? "" : strerror (errno)); if (fd >= 0) close (fd);
}
int main (void) {
	struct stat st; printf ("tmp %d %o\n", stat ("/tmp", &st), st.st_mode & 0777);
	one ("write-0644", "/tmp/a", O_WRONLY | O_CREAT | O_TRUNC, 0644);
	one ("write-0666", "/tmp/b", O_WRONLY | O_CREAT | O_TRUNC, 0666);
	one ("rdwr-0644", "/tmp/c", O_RDWR | O_CREAT | O_TRUNC, 0644);
	one ("read-after", "/tmp/a", O_RDONLY, 0);
	one ("again", "/tmp/a", O_WRONLY | O_CREAT | O_TRUNC, 0644);
	FILE *f = fopen ("/tmp/d", "w"); printf ("fopen %d\n", f != NULL);
	return 0;
}
