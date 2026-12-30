// The display modes SDL 2 lists: the same kinds after a window as before, as on Linux (libs/patches/sdl2/one-done-ends-a-change.patch).
#include <SDL2/SDL.h>
#include <stdio.h>
static void show(const char *when) {
  SDL_DisplayMode m;
  int n = SDL_GetNumDisplayModes(0);
  printf("%s displays %d modes %d\n", when, SDL_GetNumVideoDisplays(), n);
  for (int i = 0; i < n && i < 4; i++) if (!SDL_GetDisplayMode(0, i, &m)) printf("  mode %dx%d@%d\n", m.w, m.h, m.refresh_rate);
  if (!SDL_GetDesktopDisplayMode(0, &m)) printf("  desktop %dx%d@%d\n", m.w, m.h, m.refresh_rate); else printf("  desktop %s\n", SDL_GetError());
}
int main(int argc, char **argv) {
  setvbuf(stdout, NULL, _IOLBF, 0);
  SDL_Init(SDL_INIT_VIDEO);
  show("start");
  SDL_Window *w = SDL_CreateWindow("r", 0, 0, 160, 120, 0);
  for (int i = 0; i < 20; i++) { SDL_PumpEvents(); SDL_Delay(20); }
  show("after window");
  return 0;
}
