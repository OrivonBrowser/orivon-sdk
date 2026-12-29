#include <SDL.h>
#include <SDL_image.h>
#include <stdio.h>
int main(int argc, char **argv) {
  SDL_Surface *s = SDL_CreateRGBSurfaceWithFormat(0, 7, 5, 32, SDL_PIXELFORMAT_RGBA32);
  int flags = IMG_Init(IMG_INIT_PNG | IMG_INIT_TIF | IMG_INIT_WEBP | IMG_INIT_JPG);
  int saved = IMG_SavePNG(s, "/tmp/a.png");
  SDL_Surface *b = IMG_Load("/tmp/a.png");
  printf("%s sdl2image.plainname init=%x save=%d load=%dx%d\n", (flags & IMG_INIT_TIF) && (flags & IMG_INIT_WEBP) && b && b->w == 7 ? "ok" : "not ok", flags, saved, b ? b->w : 0, b ? b->h : 0);
  return 0;
}
