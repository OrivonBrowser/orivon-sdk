/* SDL 3 sound after a program's sound thread was held up once (a busy computer, a collector): what is asked for in the
 * seconds that follow is what a second of sound takes, and what waits to be heard is not longer for good. In a tab it needs
 * a press and a sound server that keeps time (tests/orivon/README.md). */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>
#define OUT(...) do { printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static SDL_AtomicInt asked, hold;
static void SDLCALL feed(void *data, SDL_AudioStream *s, int more, int total) {
  static float quiet[4096];
  int ms = SDL_SetAtomicInt(&hold, 0);
  if (ms) SDL_Delay((Uint32)ms);
  SDL_AddAtomicInt(&asked, more / 8);
  for (; more > 0; more -= (int)sizeof quiet) SDL_PutAudioStreamData(s, quiet, SDL_min(more, (int)sizeof quiet));
}
static int second(void) { int a = SDL_GetAtomicInt(&asked); Uint64 t = SDL_GetTicksNS(); SDL_Delay(1000); return (int)((SDL_GetAtomicInt(&asked) - a) * 1e9 / (double)(SDL_GetTicksNS() - t)); }
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) { OUT("init %s", SDL_GetError()); return 1; }
  SDL_Window *w = SDL_CreateWindow("audio", 320, 240, 0); SDL_Renderer *r = SDL_CreateRenderer(w, NULL); SDL_RenderPresent(r);
  SDL_AudioSpec spec = { SDL_AUDIO_F32, 2, 48000 };
  SDL_AudioStream *play = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, feed, NULL);
  if (!play) { OUT("open %s", SDL_GetError()); return 1; }
  SDL_ResumeAudioStreamDevice(play);
  SDL_Delay(1500); OUT("steady %d", second());
  const int holds[] = { 60, 150, 300, 300, 300, 1000 };
  Uint64 t = SDL_GetTicksNS(); int a = SDL_GetAtomicInt(&asked);
  for (int i = 0; i < 6; i++) {
    SDL_SetAtomicInt(&hold, holds[i]); while (SDL_GetAtomicInt(&hold)) SDL_Delay(1);
    int before = SDL_GetAtomicInt(&asked); SDL_Delay((Uint32)holds[i]);
    int s = second(), since = SDL_GetAtomicInt(&asked) - before;
    /* A second's worth and a buffer that is full again: 48600 on Linux, whose buffer is a fiftieth of a second. */
    OUT("%s held %d ms: %d in the second after, %d since the hold", since < 57600 ? "ok" : "not ok", holds[i], s, since);
  }
  int extra = (int)((SDL_GetAtomicInt(&asked) - a) - (double)(SDL_GetTicksNS() - t) * 48000 / 1e9);
  OUT("%s ahead of the clock by %d frames", extra < 12000 ? "ok" : "not ok", extra);
  SDL_Quit(); OUT("bye"); return 0;
}
