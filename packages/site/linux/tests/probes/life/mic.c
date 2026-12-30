// Records from the default source and says so, in the words e2e-mic reads from PulseAudio's pacat.
#include <pulse/error.h>
#include <pulse/simple.h>
#include <stdio.h>
#include <unistd.h>

int main (void) {
  pa_sample_spec spec = { .format = PA_SAMPLE_S16LE, .rate = 44100, .channels = 1 };
  int error = 0;
  pa_simple *stream = pa_simple_new (NULL, "mic", PA_STREAM_RECORD, NULL, "record", &spec, NULL, NULL, &error);
  if (!stream) { printf ("no stream: %s\n", pa_strerror (error)); fflush (stdout); for (;;) pause (); }
  printf ("Stream successfully created\n");
  fflush (stdout);
  for (short data[4410];;) if (pa_simple_read (stream, data, sizeof data, &error) < 0) { printf ("read: %s\n", pa_strerror (error)); return 1; }
}
