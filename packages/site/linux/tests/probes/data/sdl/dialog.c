/* SDL 3's open file dialog: what its callback is given. Press o to ask. */
#include <SDL3/SDL.h>
#include <stdio.h>

static void done (void *u, const char *const *files, int filter) {
  if (!files) printf ("sdl dialog error %s\n", SDL_GetError ());
  else if (!*files) printf ("sdl dialog cancelled\n");
  else printf ("sdl dialog file %s\n", *files);
  fflush (stdout);
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  if (!SDL_Init (SDL_INIT_VIDEO)) { printf ("sdl init %s\n", SDL_GetError ()); return 1; }
  SDL_Window *w = SDL_CreateWindow ("dialog", 640, 480, 0);
  SDL_Renderer *r = SDL_CreateRenderer (w, NULL);
  SDL_DialogFileFilter filters[] = { { "Text", "txt" } };
  printf ("sdl ready\n");
  for (;;) {
    SDL_Event e;
    while (SDL_PollEvent (&e)) {
      if (e.type == SDL_EVENT_QUIT) return 0;
      if (e.type == SDL_EVENT_KEY_DOWN && e.key.key == SDLK_O) SDL_ShowOpenFileDialog (done, NULL, w, filters, 1, NULL, false);
    }
    SDL_SetRenderDrawColor (r, 40, 90, 40, 255); SDL_RenderClear (r); SDL_RenderPresent (r); SDL_Delay (30);
  }
}
