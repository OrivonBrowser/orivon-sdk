/* SDL_image in the sdl2 set reads WebP and TIFF: two pictures of one red colour, read from files beside the program. */
#include <SDL.h>
#include <SDL_image.h>
#include <stdio.h>
int main (void) {
  const char *files[] = { "/orivon/app/red.webp", "/orivon/app/red.tiff" };
  for (int i = 0; i < 2; i++) {
    const char *f = files[i];
    if (getenv ("HERE")) { static char at[512]; snprintf (at, sizeof at, "%s/%s", getenv ("HERE"), f + 12); f = at; }
    SDL_Surface *s = IMG_Load (f);
    if (!s) { printf ("image %d none %s\n", i, IMG_GetError ()); continue; }
    SDL_Surface *c = SDL_ConvertSurfaceFormat (s, SDL_PIXELFORMAT_ARGB8888, 0);
    printf ("image %d %dx%d %08x\n", i, c->w, c->h, *(Uint32 *) c->pixels);
  }
  puts ("end"); return 0;
}
