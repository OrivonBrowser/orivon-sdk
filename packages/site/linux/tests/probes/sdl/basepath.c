// basepath.c: SDL_GetBasePath names a folder that is there, holding the files shipped with the program, as on Linux the
// folder of the program does: "enumerate 1" and the shipped files listed (build against libs/patches/sdl3/base-path.patch).
#include <SDL3/SDL.h>
#include <stdio.h>
static SDL_EnumerationResult each(void *u, const char *dir, const char *name) {
  char full[512]; SDL_PathInfo info;
  SDL_snprintf(full, sizeof full, "%s%s", dir, name);
  const bool ok = SDL_GetPathInfo(full, &info);
  printf("  %s %s\n", name, ok ? "" : SDL_GetError());
  return SDL_ENUM_CONTINUE;
}
int main(void) {
  setvbuf(stdout, NULL, _IOLBF, 0);
  const char *base = SDL_GetBasePath();
  printf("base %s\n", base ? base : SDL_GetError());
  printf("enumerate %d %s\n", SDL_EnumerateDirectory(base, each, NULL), SDL_GetError());
  return 0;
}
