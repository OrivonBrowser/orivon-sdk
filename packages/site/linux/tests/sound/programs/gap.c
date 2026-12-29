// One stream of sound at an asked latency, played for some seconds, for timeline.ts to watch: through SDL 2 (default),
// SDL 3 (-DUSE_SDL3) or ALSA (-DUSE_ALSA).   gap <latency ms> [seconds]
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#define RATE 48000
static long played;
static void tone(short *s, int frames) {
  for (int i = 0; i < frames; i++, played++) s[2 * i] = s[2 * i + 1] = (short)(8000 * sin(2 * M_PI * 1000 * played / RATE));
}

#if defined(USE_ALSA)
#include <alsa/asoundlib.h>
int main(int argc, char **argv) {
  int ms = argc > 1 ? atoi(argv[1]) : 100, seconds = argc > 2 ? atoi(argv[2]) : 8;
  snd_pcm_t *pcm;
  short block[2 * 256];
  int under = 0, err = snd_pcm_open(&pcm, "default", SND_PCM_STREAM_PLAYBACK, 0);
  if (err < 0 || (err = snd_pcm_set_params(pcm, SND_PCM_FORMAT_S16, SND_PCM_ACCESS_RW_INTERLEAVED, 2, RATE, 1, ms * 1000)) < 0) {
    printf("alsa: %s\n", snd_strerror(err));
    return 1;
  }
  while (played < (long)RATE * seconds) {
    tone(block, 256);
    snd_pcm_sframes_t n = snd_pcm_writei(pcm, block, 256);
    if (n < 0) { under++; if (snd_pcm_recover(pcm, n, 1) < 0) return 1; }
  }
  snd_pcm_drain(pcm);
  snd_pcm_close(pcm);
  printf("alsa: %d underruns said\n", under);
  return 0;
}
#elif defined(USE_SDL3)
#include <SDL3/SDL.h>
static void fill(void *u, SDL_AudioStream *stream, int need, int total) {
  short block[2 * 512];
  while (need > 0) {
    int frames = need / 4 > 512 ? 512 : (need + 3) / 4;
    tone(block, frames);
    SDL_PutAudioStreamData(stream, block, frames * 4);
    need -= frames * 4;
  }
}
int main(int argc, char **argv) {
  int ms = argc > 1 ? atoi(argv[1]) : 100, seconds = argc > 2 ? atoi(argv[2]) : 8;
  char frames[16];
  snprintf(frames, sizeof frames, "%d", RATE * ms / 2000);
  SDL_SetHint(SDL_HINT_AUDIO_DEVICE_SAMPLE_FRAMES, frames);
  if (!SDL_Init(SDL_INIT_AUDIO)) { printf("init: %s\n", SDL_GetError()); return 1; }
  SDL_AudioSpec spec = { SDL_AUDIO_S16, 2, RATE };
  SDL_AudioStream *stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, fill, NULL);
  if (!stream) { printf("open: %s\n", SDL_GetError()); return 1; }
  SDL_ResumeAudioStreamDevice(stream);
  while (played < (long)RATE * seconds) SDL_Delay(10);
  SDL_Quit();
  printf("sdl3 played\n");
  return 0;
}
#else
#include <SDL2/SDL.h>
static void fill(void *u, Uint8 *out, int n) { tone((short *)out, n / 4); }
int main(int argc, char **argv) {
  int ms = argc > 1 ? atoi(argv[1]) : 100, seconds = argc > 2 ? atoi(argv[2]) : 8;
  if (SDL_Init(SDL_INIT_AUDIO) != 0) { printf("init: %s\n", SDL_GetError()); return 1; }
  int samples = 64;
  while (samples * 2 <= RATE * ms / 2000) samples *= 2;   // two buffers of this make the asked latency
  SDL_AudioSpec want = { .freq = RATE, .format = AUDIO_S16SYS, .channels = 2, .samples = samples, .callback = fill }, have;
  SDL_AudioDeviceID out = SDL_OpenAudioDevice(NULL, 0, &want, &have, 0);
  if (!out) { printf("open: %s\n", SDL_GetError()); return 1; }
  SDL_PauseAudioDevice(out, 0);
  while (played < (long)RATE * seconds) SDL_Delay(10);
  SDL_CloseAudioDevice(out);
  SDL_Quit();
  printf("sdl2 played\n");
  return 0;
}
#endif
