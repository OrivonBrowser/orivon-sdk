/* SDL_Delay(100) measured twenty times, the first ones right after SDL_Init. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>
int main(int argc, char **argv) {
  SDL_Init(SDL_INIT_EVENTS);
  Uint64 worst = 0;
  for (int i = 0; i < 20; i++) { Uint64 a = SDL_GetTicks(); SDL_Delay(100); Uint64 d = SDL_GetTicks() - a; if (d > worst) worst = d; printf("CHK delay-%d %d\n", i, (int)d); }
  printf("CHK worst %d\nCHK quit\n", (int)worst); fflush(stdout); SDL_Delay(5000); return 0;
}
