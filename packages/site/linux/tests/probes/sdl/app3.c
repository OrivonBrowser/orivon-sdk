/* SDL 3 as an app with callbacks: an assertion reported, a child waited for, a file dialog asked for. */
#define SDL_MAIN_USE_CALLBACKS 1
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static int answered;
static void SDLCALL chosen(void *u, const char *const *list, int filter) { answered = 1; OUT("SDL_ShowOpenFileDialog", "%s", list ? (list[0] ? "chosen" : "cancelled") : "error"); }
SDL_AppResult SDL_AppInit(void **state, int argc, char **argv) {
  if (argc > 1) return SDL_APP_SUCCESS; /* the child */
  SDL_Init(SDL_INIT_VIDEO);
  OUT("SDL_EnterAppMainCallbacks", "init");
  static SDL_AssertData data = { true, 0, "condition", NULL, 0, NULL, NULL };
  OUT("SDL_ReportAssertion", "%d", (int)SDL_ReportAssertion(&data, "f", "file.c", 3));
  const char *args[] = { SDL_getenv("CHILD") ? SDL_getenv("CHILD") : argv[0], "child", NULL };
  SDL_Process *p = SDL_CreateProcess(args, false);
  if (p) { int code = -1; bool ended = SDL_WaitProcess(p, true, &code); OUT("SDL_WaitProcess", "%d %d", ended, code); SDL_DestroyProcess(p); OUT("SDL_DestroyProcess", "v"); }
  else OUT("SDL_CreateProcess-self", "%s", SDL_GetError());
  SDL_ShowOpenFileDialog(chosen, NULL, NULL, NULL, 0, NULL, false);
  return SDL_APP_CONTINUE;
}
SDL_AppResult SDL_AppIterate(void *state) { static int n; SDL_Delay(20); if (answered || ++n > 200) { OUT("done", "1"); return SDL_APP_SUCCESS; } return SDL_APP_CONTINUE; }
SDL_AppResult SDL_AppEvent(void *state, SDL_Event *e) { return SDL_APP_CONTINUE; }
void SDL_AppQuit(void *state, SDL_AppResult r) {}
