/* limit-snd: sound connections of one program, each with a stream, and streams of one connection. */
#include "limit.h"
#include <pulse/pulseaudio.h>
#include <pulse/simple.h>
#include <pulse/error.h>
static const pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 2 };
static int simple (void) {
  pa_simple *s[80]; int n = 0, e = 0;
  while (n < 80 && (s[n] = pa_simple_new (NULL, "limit", PA_STREAM_PLAYBACK, NULL, "x", &spec, NULL, NULL, &e))) n++;
  if (n < 80) printf ("refused with: %s\n", pa_strerror (e));
  for (int i = 0; i < n; i++) pa_simple_free (s[i]);
  return n;
}
static int streams (void) {
  pa_mainloop *m = pa_mainloop_new (); pa_context *c = pa_context_new (pa_mainloop_get_api (m), "streams");
  pa_context_connect (c, NULL, 0, NULL);
  while (pa_context_get_state (c) != PA_CONTEXT_READY) { if (!PA_CONTEXT_IS_GOOD (pa_context_get_state (c))) return -1; pa_mainloop_iterate (m, 1, NULL); }
  int n = 0; pa_stream *all[80];
  for (; n < 80; n++) {
    pa_stream *s = all[n] = pa_stream_new (c, "s", &spec, NULL);
    if (!s || pa_stream_connect_playback (s, NULL, NULL, 0, NULL, NULL) < 0) break;
    while (pa_stream_get_state (s) == PA_STREAM_CREATING) pa_mainloop_iterate (m, 1, NULL);
    if (pa_stream_get_state (s) != PA_STREAM_READY) { printf ("stream %d refused: %s\n", n + 1, pa_strerror (pa_context_errno (c))); break; }
  }
  for (int i = 0; i < n; i++) { pa_stream_disconnect (all[i]); pa_stream_unref (all[i]); }
  for (int i = 0; i < 20; i++) pa_mainloop_iterate (m, 0, NULL);
  pa_context_disconnect (c); pa_context_unref (c); pa_mainloop_free (m);
  return n;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  int a = simple (), b = simple ();
  judge ("H014", "sound connections", a, b, 1, 32);
  a = streams (); b = streams ();
  judge ("H038", "streams of one connection", a, b, 32, 32);
  return 0;
}
