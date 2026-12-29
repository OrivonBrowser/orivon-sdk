/* An SDL 3 window with a square that follows the mouse; a key changes its colour, Escape ends. It waits for events, so a
   still window costs nothing. The same source builds for Linux and for the web. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>

int main(int argc, char **argv)
{
  SDL_Window *window;
  SDL_Renderer *renderer;
  if (!SDL_Init(SDL_INIT_VIDEO) || !SDL_CreateWindowAndRenderer("Hello", 640, 480, SDL_WINDOW_RESIZABLE, &window, &renderer)) {
    fprintf(stderr, "no window: %s\n", SDL_GetError());
    return 1;
  }
  SDL_FRect square = { 290, 210, 60, 60 };
  Uint8 colour = 0;
  bool running = true;
  SDL_Event event;
  while (running && SDL_WaitEvent(&event)) {
    do {
      if (event.type == SDL_EVENT_QUIT) running = false;
      else if (event.type == SDL_EVENT_MOUSE_MOTION) {
        square.x = event.motion.x - square.w / 2;
        square.y = event.motion.y - square.h / 2;
      } else if (event.type == SDL_EVENT_KEY_DOWN) {
        if (event.key.key == SDLK_ESCAPE) running = false;
        printf("key %s\n", SDL_GetKeyName(event.key.key));
        colour += 60;
      }
    } while (SDL_PollEvent(&event));
    SDL_SetRenderDrawColor(renderer, 30, 30, 46, 255);
    SDL_RenderClear(renderer);
    SDL_SetRenderDrawColor(renderer, 238, 187, colour, 255);
    SDL_RenderFillRect(renderer, &square);
    SDL_RenderPresent(renderer);
  }
  SDL_DestroyRenderer(renderer);
  SDL_DestroyWindow(window);
  SDL_Quit();
  return 0;
}
