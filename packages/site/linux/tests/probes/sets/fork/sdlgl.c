/* SDL 2 with desktop OpenGL (the libgl set) and SDL_net in one program: an old-style triangle read back, and one byte
 * sent by SDL_net to a socket of its own. */
#include <SDL.h>
#include <SDL_net.h>
#include <SDL_opengl.h>
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <stdio.h>
#include <sys/socket.h>
int main (void) {
  if (SDL_Init (SDL_INIT_VIDEO)) { printf ("sdl %s\n", SDL_GetError ()); return 1; }
  SDL_Window *w = SDL_CreateWindow ("gl", 0, 0, 400, 300, SDL_WINDOW_OPENGL);
  SDL_GLContext c = w ? SDL_GL_CreateContext (w) : NULL;
  if (!c) { printf ("gl no context %s\n", SDL_GetError ()); return 1; }
  printf ("gl version %s\n", (const char *) glGetString (GL_VERSION));
  unsigned char px[4] = { 0 };
  for (int i = 0; i < 3; i++) {
    glClearColor (0, 0, 1, 1); glClear (GL_COLOR_BUFFER_BIT);
    glBegin (GL_TRIANGLES); glColor3f (1, 0, 0); glVertex2f (-1, -1); glVertex2f (1, -1); glVertex2f (0, 1); glEnd ();
    glReadPixels (200, 100, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    SDL_GL_SwapWindow (w); SDL_Delay (100);
  }
  printf ("gl pixel %d %d %d error %u\n", px[0], px[1], px[2], glGetError ());
  char got = 0;
  /* SDL_net listens on every address alone, which a site asks a permission for: the server here is a plain socket. */
  struct sockaddr_in at = { .sin_family = AF_INET, .sin_port = htons (24817), .sin_addr = { htonl (INADDR_LOOPBACK) } };
  int server = socket (AF_INET, SOCK_STREAM, 0), peer = -1;
  if (server < 0 || bind (server, (struct sockaddr *) &at, sizeof at) || listen (server, 1)) { printf ("net listen %d\n", errno); return 1; }
  IPaddress self; TCPsocket client;
  if (SDLNet_Init () || SDLNet_ResolveHost (&self, "127.0.0.1", 24817) || !(client = SDLNet_TCP_Open (&self))) { printf ("net connect %s\n", SDLNet_GetError ()); return 1; }
  peer = accept (server, NULL, NULL);
  if (peer >= 0 && SDLNet_TCP_Send (client, "x", 1) == 1 && recv (peer, &got, 1, 0) == 1) printf ("net got %c\n", got);
  else printf ("net failed %d %s\n", errno, SDLNet_GetError ());
  puts ("end"); return 0;
}
