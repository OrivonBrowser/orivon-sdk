// Records through ALSA: the site asks for the microphone.
#include <alsa/asoundlib.h>
int main(void) {
  snd_pcm_t *p;
  static short b[4800];
  if (snd_pcm_open(&p, "default", SND_PCM_STREAM_CAPTURE, 0)) return 1;
  snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 48000, 1, 100000);
  snd_pcm_readi(p, b, 2400);
  return 0;
}
