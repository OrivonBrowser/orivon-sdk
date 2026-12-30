/* A server on every address, as SDL_net, and most servers, open one. */
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
int main (void) {
	for (int type = SOCK_STREAM; type <= SOCK_DGRAM; type++) {
		int s = socket (AF_INET, type, 0), one = 1; struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons (45871), .sin_addr.s_addr = INADDR_ANY };
		printf ("socket %d\n", s >= 0);
		if (type == SOCK_STREAM) printf ("reuse %d %s\n", setsockopt (s, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one), strerror (errno));
		errno = 0; printf ("bind %d %s\n", bind (s, (struct sockaddr *) &a, sizeof a), strerror (errno));
		if (type == SOCK_STREAM) { errno = 0; printf ("listen %d %s\n", listen (s, 5), strerror (errno)); errno = 0; printf ("nonblock %d %s\n", fcntl (s, F_SETFL, O_NONBLOCK), strerror (errno)); }
		else { errno = 0; printf ("broadcast %d %s\n", setsockopt (s, SOL_SOCKET, SO_BROADCAST, &one, sizeof one), strerror (errno)); struct sockaddr_in g; socklen_t n = sizeof g; printf ("name %d %d\n", getsockname (s, (struct sockaddr *) &g, &n), ntohs (g.sin_port)); }
		close (s);
	}
	return 0;
}
