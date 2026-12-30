// What snd_pcm_delay, avail and pa_stream_get_latency say while ALSA plays 200 ms buffers: a video player steers by them.
#include <alsa/asoundlib.h>
#include "common.h"
int main(void) {
  snd_pcm_t *p;
  if (snd_pcm_open(&p, "default", SND_PCM_STREAM_PLAYBACK, 0)) return 1;
  snd_pcm_set_params(p, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, 44100, 1, 200000);
  snd_pcm_uframes_t buffer, period;
  snd_pcm_get_params(p, &buffer, &period);
  printf("# buffer %lu period %lu\n", buffer, period);
  static short s[2048];
  double t0 = now(), next = 0;
  long written = 0;
  sleep(2);  // the press
  t0 = now();
  long worst = 0;
  while (now() - t0 < 8) {
    snd_pcm_sframes_t n = snd_pcm_writei(p, s, 1024);
    if (n < 0) n = snd_pcm_recover(p, n, 1);
    else written += n;
    snd_pcm_sframes_t d = 0, a = 0;
    int e = snd_pcm_avail_delay(p, &a, &d);
    if (now() - t0 > 3 && d > worst) worst = d;
    if (now() - t0 >= next) { printf("# t %.2f written %ld delay %ld avail %ld err %d heard %.2f\n", now() - t0, written, (long)d, (long)a, e, (written - d) / 44100.0); next += 0.5; }
  }
  // What was written less the delay is what has been heard: it follows the clock.
  snd_pcm_sframes_t d = 0;
  snd_pcm_delay(p, &d);
  double heard = (written - d) / 44100.0, ran = now() - t0;
  check("alsa.delay_follows_what_is_heard", heard > ran - 1.0 && heard < ran + 0.3, "heard %.2f s after %.2f s", heard, ran);
  check("alsa.delay_within_buffer_and_device", worst < (long)buffer + 44100 / 2, "%ld frames, buffer %lu", worst, buffer);
  printf("# done\n");
  return 0;
}
