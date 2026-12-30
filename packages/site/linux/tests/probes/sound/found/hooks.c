// A program that uses alsa-lib's PCM hook calls must link (they are built without dlopen, so it may be refused at run time).
#include <alsa/asoundlib.h>
#include <stdio.h>
static int closing(snd_pcm_hook_t *h) { return 0; }
int main(void) {
  snd_pcm_t *p;
  if (snd_pcm_open(&p, "default", SND_PCM_STREAM_PLAYBACK, 0)) return 1;
  snd_pcm_hook_t *h = 0;
  // Only a pcm of the hooks type takes one (alsa-lib asserts otherwise): linking is what is checked.
  int r = snd_pcm_type(p) == SND_PCM_TYPE_HOOKS ? snd_pcm_hook_add(&h, p, SND_PCM_HOOK_TYPE_CLOSE, closing, 0) : 0;
  printf("ok hooks.link %s\n", snd_strerror(r));
  return 0;
}
