#include <SDL.h>
#include <SDL_image.h>
#include <stdio.h>
#include <errno.h>
#include <string.h>
#include <unistd.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
int main(int argc, char **argv) {
  SDL_Surface *s = SDL_CreateRGBSurfaceWithFormat(0, 4, 4, 32, SDL_PIXELFORMAT_RGBA32);
  SDL_ClearError(); int r = IMG_SavePNG(s, "o.png"); OUT("savepng-cwd", "%d %s", r, SDL_GetError());
  SDL_ClearError(); r = IMG_SavePNG(s, "/tmp/o.png"); OUT("savepng-tmp", "%d %s", r, SDL_GetError());
  SDL_ClearError(); r = SDL_SaveBMP(s, "o.bmp"); OUT("savebmp", "%d %s", r, SDL_GetError());
  FILE *f = fopen("w.txt", "wb"); OUT("fopen", "%d %s", !!f, f ? "" : strerror(errno)); if (f) { size_t w = fwrite("x", 1, 1, f); int c = fclose(f); OUT("fclose", "%zu %d %s", w, c, c ? strerror(errno) : ""); }
  SDL_RWops *o = SDL_RWFromFile("w2.txt", "wb"); if (o) { SDL_RWwrite(o, "y", 1, 1); int c = SDL_RWclose(o); OUT("rwclose", "%d %s", c, SDL_GetError()); }
  OUT("quit", "1"); sleep(8); return 0;
}
