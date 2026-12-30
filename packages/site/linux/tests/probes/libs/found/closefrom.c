// A daemon's first step: every descriptor past stderr closed, one by one, then the program goes on.
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>
int main (void) {
	printf ("close.start 1\n"); fflush (stdout);
	int last = 0, bad = 0;
	for (int fd = 3; fd < 1024; fd++) { if (close (fd) == 0) last = fd; else if (errno != EBADF) bad = errno; }
	printf ("close.done %d %d\n", last >= 0, bad); fflush (stdout);
	int fd = open ("/tmp/after", O_CREAT | O_WRONLY, 0600);
	printf ("close.open %d\n", fd >= 0);
	return 0;
}
