// pkgs: SDL2_net sdl2
/* SDL_net over this computer's own loopback: resolve, a TCP listener and client, a UDP datagram, a socket set. */
#include <SDL.h>
#include <SDL_net.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <unistd.h>
#include "p.h"
int main (int argc, char **argv) {
	P ("sdlnet.init", "%d", SDLNet_Init ());
	IPaddress any, to; int r = SDLNet_ResolveHost (&to, "127.0.0.1", 45871); P ("sdlnet.resolve", "%d %08x", r, SDL_SwapBE32 (to.host));
	SDLNet_ResolveHost (&any, NULL, 45871);
	TCPsocket s = SDLNet_TCP_Open (&any); P ("sdlnet.tcp.listen", "%d", s != NULL); if (s) SDLNet_TCP_Close (s);
	/* The client's part against a plain server on the loopback, which a tab allows without a grant. */
	int ls = socket (AF_INET, SOCK_STREAM, 0), one = 1; setsockopt (ls, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
	struct sockaddr_in at = { .sin_family = AF_INET, .sin_port = htons (45873), .sin_addr.s_addr = htonl (INADDR_LOOPBACK) };
	int bound = bind (ls, (struct sockaddr *) &at, sizeof at); P ("sdlnet.plain.listen", "%d %d", bound, listen (ls, 5));
	SDLNet_ResolveHost (&to, "127.0.0.1", 45873);
	TCPsocket c = SDLNet_TCP_Open (&to); P ("sdlnet.tcp.connect", "%d", c != NULL);
	int a = c ? accept (ls, NULL, NULL) : -1; P ("sdlnet.tcp.accept", "%d", a >= 0);
	if (c && a >= 0) {
		char b[8] = ""; int r;
		SDLNet_SocketSet set = SDLNet_AllocSocketSet (2); SDLNet_TCP_AddSocket (set, c);
		P ("sdlnet.set.empty", "%d", SDLNet_CheckSockets (set, 50));
		P ("sdlnet.tcp.send", "%d", SDLNet_TCP_Send (c, "ping", 4));
		r = recv (a, b, 4, MSG_WAITALL); P ("sdlnet.plain.recv", "%d %s", r, b); send (a, "pong", 4, 0);
		r = SDLNet_CheckSockets (set, 2000); P ("sdlnet.set.ready", "%d %d", r, SDLNet_SocketReady (c) != 0);
		r = SDLNet_TCP_Recv (c, b, 4); P ("sdlnet.tcp.recv", "%d %s", r, b);
		close (a); P ("sdlnet.tcp.closed", "%d", SDLNet_TCP_Recv (c, b, 4) <= 0); SDLNet_TCP_Close (c);
	}
	UDPsocket u = SDLNet_UDP_Open (45872); P ("sdlnet.udp.open", "%d", u != NULL); if (!u) return 0;
	UDPpacket *out = SDLNet_AllocPacket (64), *in = SDLNet_AllocPacket (64);
	SDLNet_ResolveHost (&out->address, "127.0.0.1", 45872); memcpy (out->data, "datagram", 9); out->len = 9;
	P ("sdlnet.udp.send", "%d", SDLNet_UDP_Send (u, -1, out));
	int got = 0; for (int i = 0; i < 200 && got == 0; i++) { got = SDLNet_UDP_Recv (u, in); SDL_Delay (10); }
	P ("sdlnet.udp.recv", "%d %s", got, got > 0 ? (char *) in->data : "-");
	P ("end.sdlnet", "ok"); SDLNet_Quit (); return 0;
}
