/* A window that says each key, text and button event. "s" starts text input, as a name field does; it ends at Return. */
#include <SDL.h>
#include <stdio.h>

int main(void)
{
  if (SDL_Init(SDL_INIT_VIDEO) != 0) return 1;
  SDL_Window *w = SDL_CreateWindow("textinput", 0, 0, 400, 300, SDL_WINDOW_SHOWN);
  SDL_StopTextInput();
  setvbuf(stdout, NULL, _IONBF, 0);
  printf("ready\n");
  for (int frames = 0; frames < 3000; frames++) {
    SDL_Event e;
    while (SDL_PollEvent(&e)) {
      if (e.type == SDL_KEYDOWN) {
        printf("down %s\n", SDL_GetKeyName(e.key.keysym.sym));
        if (e.key.keysym.sym == SDLK_s && !SDL_IsTextInputActive()) { SDL_StartTextInput(); printf("text input on\n"); }
        if (e.key.keysym.sym == SDLK_RETURN) SDL_StopTextInput();
        if (e.key.keysym.sym == SDLK_ESCAPE) return 0;
      }
      if (e.type == SDL_MOUSEBUTTONDOWN) printf("button at %d %d\n", e.button.x, e.button.y);
      if (e.type == SDL_TEXTINPUT) printf("text %s\n", e.text.text);
      if (e.type == SDL_TEXTEDITING) printf("editing [%s]\n", e.edit.text);
    }
    SDL_Surface *s = SDL_GetWindowSurface(w);
    SDL_FillRect(s, NULL, SDL_MapRGB(s->format, frames % 256, 80, 80));
    SDL_UpdateWindowSurface(w);
    SDL_Delay(16);
  }
  return 0;
}
