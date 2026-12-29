// A second of 1 kHz through ALSA's "default" device, then through libpulse-simple, then as much recorded back.
// Prints what each took, so that a run on Linux and one on the program host can be laid beside each other.
#include <alsa/asoundlib.h>
#include <pulse/error.h>
#include <pulse/simple.h>
#include <math.h>
#include <stdio.h>
#include <time.h>

#define RATE 44100

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec / 1e9;
}

static short tone[RATE * 2];

int main(void) {
  for (int i = 0; i < RATE; i++)
    tone[2 * i] = tone[2 * i + 1] = (short)(16000 * sin(2 * M_PI * 1000 * i / RATE));

  snd_pcm_t *pcm;
  int err = snd_pcm_open(&pcm, "default", SND_PCM_STREAM_PLAYBACK, 0);
  if (err < 0) { printf("alsa open: %s\n", snd_strerror(err)); return 1; }
  err = snd_pcm_set_params(pcm, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, RATE, 1, 100000);
  if (err < 0) { printf("alsa params: %s\n", snd_strerror(err)); return 1; }
  double start = now();
  long written = 0;
  while (written < RATE) {
    snd_pcm_sframes_t n = snd_pcm_writei(pcm, tone + 2 * written, RATE - written < 1024 ? RATE - written : 1024);
    if (n < 0) n = snd_pcm_recover(pcm, n, 0);
    if (n < 0) { printf("alsa write: %s\n", snd_strerror(n)); return 1; }
    written += n;
  }
  snd_pcm_sframes_t delay = 0;
  snd_pcm_delay(pcm, &delay);
  snd_pcm_drain(pcm);
  printf("alsa played %ld frames, took %.1f s, delay before drain %s\n", written, now() - start, delay > 0 ? "positive" : "none");
  snd_pcm_close(pcm);

  pa_sample_spec spec = { PA_SAMPLE_S16LE, RATE, 2 };
  int perr;
  pa_simple *s = pa_simple_new(NULL, "tone", PA_STREAM_PLAYBACK, NULL, "tone", &spec, NULL, NULL, &perr);
  if (!s) { printf("simple: %s\n", pa_strerror(perr)); return 1; }
  start = now();
  if (pa_simple_write(s, tone, sizeof tone, &perr) < 0 || pa_simple_drain(s, &perr) < 0) { printf("simple: %s\n", pa_strerror(perr)); return 1; }
  printf("simple played, took %.1f s\n", now() - start);
  pa_simple_free(s);

  err = snd_pcm_open(&pcm, "default", SND_PCM_STREAM_CAPTURE, 0);
  if (err < 0) { printf("alsa capture: %s\n", snd_strerror(err)); return 1; }
  err = snd_pcm_set_params(pcm, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 1, 16000, 1, 100000);
  if (err < 0) { printf("alsa capture params: %s\n", snd_strerror(err)); return 1; }
  static short heard[16000];
  long got = 0;
  while (got < 16000) {
    snd_pcm_sframes_t n = snd_pcm_readi(pcm, heard + got, 16000 - got);
    if (n < 0) n = snd_pcm_recover(pcm, n, 0);
    if (n < 0) { printf("alsa read: %s\n", snd_strerror(n)); return 1; }
    got += n;
  }
  printf("alsa recorded %ld frames\n", got);
  snd_pcm_close(pcm);
  return 0;
}
