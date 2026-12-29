// SDL 2's PulseAudio driver: the devices it lists, a second of tone through its callback, half a second recorded.
#include <SDL2/SDL.h>
#include <math.h>
#include <stdio.h>

static int played, recorded;
static void fill(void *u, Uint8 *out, int n) {
  Sint16 *s = (Sint16 *)out;
  for (int i = 0; i < n / 4; i++, played++) s[2 * i] = s[2 * i + 1] = (Sint16)(16000 * sin(2 * M_PI * 1000 * played / 48000.0));
}
static void take(void *u, Uint8 *in, int n) { recorded += n / 2; }

int main(void) {
  if (SDL_Init(SDL_INIT_AUDIO) != 0) { printf("init: %s\n", SDL_GetError()); return 1; }
  printf("driver %s, %d outputs, %d inputs\n", SDL_GetCurrentAudioDriver(), SDL_GetNumAudioDevices(0), SDL_GetNumAudioDevices(1));
  SDL_AudioSpec want = { .freq = 48000, .format = AUDIO_S16SYS, .channels = 2, .samples = 1024, .callback = fill }, have;
  SDL_AudioDeviceID out = SDL_OpenAudioDevice(NULL, 0, &want, &have, 0);
  if (!out) { printf("open: %s\n", SDL_GetError()); return 1; }
  Uint32 start = SDL_GetTicks();
  SDL_PauseAudioDevice(out, 0);
  while (played < 48000 && SDL_GetTicks() - start < 5000) SDL_Delay(10);
  printf("played %s, about a second %s\n", played >= 48000 ? "all" : "part", SDL_GetTicks() - start < 1600 ? "yes" : "no");
  SDL_CloseAudioDevice(out);
  SDL_AudioSpec mic = { .freq = 16000, .format = AUDIO_S16SYS, .channels = 1, .samples = 512, .callback = take };
  SDL_AudioDeviceID in = SDL_OpenAudioDevice(NULL, 1, &mic, &have, 0);
  if (!in) { printf("capture: %s\n", SDL_GetError()); return 1; }
  start = SDL_GetTicks();
  SDL_PauseAudioDevice(in, 0);
  while (recorded < 8000 && SDL_GetTicks() - start < 5000) SDL_Delay(10);
  printf("recorded %s\n", recorded >= 8000 ? "all" : "part");
  SDL_CloseAudioDevice(in);
  SDL_Quit();
  return 0;
}
