/* SDL 2's first renderer, in a program that links libGL (first: opengl) or none (first: opengles2). Built with the sdl2
 * set and, for libGL, the gl set before it; it prints "ok renderer <name>". */
#include <SDL.h>
#include <stdio.h>
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  if (SDL_Init (SDL_INIT_VIDEO)) return 1;
  SDL_RendererInfo info = { 0 };
  SDL_GetRenderDriverInfo (0, &info);
  printf ("drivers %d first %s\n", SDL_GetNumRenderDrivers (), info.name ? info.name : "-");
  SDL_Window *w = SDL_CreateWindow ("t", 0, 0, 64, 64, 0);
  SDL_Renderer *r = SDL_CreateRenderer (w, 0, 0);
  if (!r) printf ("not ok renderer %s\n", SDL_GetError ());
  else SDL_GetRendererInfo (r, &info), printf ("ok renderer %s\n", info.name);
  printf ("done\n");
  return 0;
}
