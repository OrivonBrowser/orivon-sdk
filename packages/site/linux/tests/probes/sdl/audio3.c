/* SDL 3 sound: playback takes the samples at the rate it was asked for, pause holds them, and a recording hears the
 * microphone. Printed once a second after a key or click, which a browser asks for before it lets a page be heard. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <math.h>
#include <stdio.h>
#define OUT(...) do { printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static SDL_AudioStream *play;
static float tone[48000 * 2];
static void wait_ms(int ms) { Uint64 end = SDL_GetTicks() + (Uint64)ms; SDL_Event e; while (SDL_GetTicks() < end) { while (SDL_PollEvent(&e)) {} SDL_Delay(10); } }
static int rate(int ms) {
  SDL_ClearAudioStream(play); SDL_PutAudioStreamData(play, tone, sizeof tone); SDL_PutAudioStreamData(play, tone, sizeof tone);
  int a = SDL_GetAudioStreamQueued(play); wait_ms(ms); int b = SDL_GetAudioStreamQueued(play);
  return (int)((a - b) / 8 * 1000LL / ms);
}
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) { OUT("init %s", SDL_GetError()); return 1; }
  OUT("driver %s", SDL_GetCurrentAudioDriver());
  SDL_Window *w = SDL_CreateWindow("audio", 320, 240, 0); SDL_Renderer *r = SDL_CreateRenderer(w, NULL); SDL_RenderPresent(r);
  int n = 0; SDL_AudioDeviceID *d = SDL_GetAudioPlaybackDevices(&n); OUT("playback devices %d", n); SDL_free(d); d = SDL_GetAudioRecordingDevices(&n); OUT("recording devices %d", n); SDL_free(d);
  for (int i = 0; i < 48000; i++) tone[2 * i] = tone[2 * i + 1] = 0.3f * sinf(i * 2 * 3.14159265f * 440 / 48000);
  SDL_AudioSpec spec = { SDL_AUDIO_F32, 2, 48000 };
  play = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, NULL, NULL);
  if (!play) { OUT("open %s", SDL_GetError()); return 1; }
  OUT("paused at open %d", SDL_AudioStreamDevicePaused(play)); SDL_ResumeAudioStreamDevice(play);
  OUT("rate before a gesture %d", rate(1500));
  OUT("press"); SDL_Event e; Uint64 limit = SDL_GetTicks() + 30000; bool pressed = false;
  while (!pressed && SDL_GetTicks() < limit) { while (SDL_PollEvent(&e)) if (e.type == SDL_EVENT_KEY_DOWN || e.type == SDL_EVENT_MOUSE_BUTTON_DOWN) pressed = true; SDL_Delay(10); }
  wait_ms(500); OUT("rate playing %d", rate(2000));
  SDL_PauseAudioStreamDevice(play); OUT("rate paused %d", rate(1000)); SDL_ResumeAudioStreamDevice(play);
  OUT("gain %d %.2f", SDL_SetAudioStreamGain(play, 0.5f), SDL_GetAudioStreamGain(play));
  OUT("rate resumed %d", rate(1000));
  for (int i = 0; i < 20; i++) { SDL_AudioStream *s = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, NULL, NULL); if (!s) { OUT("open %d failed %s", i, SDL_GetError()); break; } SDL_ResumeAudioStreamDevice(s); SDL_DestroyAudioStream(s); }
  OUT("reopened twenty times"); OUT("rate after reopen %d", rate(1000));
  OUT("hide"); wait_ms(2500); OUT("rate hidden %d", rate(2000)); wait_ms(2000);
  SDL_AudioStream *rec = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_RECORDING, &spec, NULL, NULL);
  if (!rec) OUT("record %s", SDL_GetError()); else { SDL_ResumeAudioStreamDevice(rec); wait_ms(3000); int got = SDL_GetAudioStreamAvailable(rec); OUT("recorded %d frames in 3s", got / 8); SDL_DestroyAudioStream(rec); }
  SDL_Quit(); OUT("bye"); return 0;
}
