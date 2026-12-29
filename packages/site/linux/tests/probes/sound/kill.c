// Two processes play at once; one is killed: its tone stops there, the other goes on, and the server forgets its stream.
#include <pulse/simple.h>
#include <math.h>
#include <signal.h>
#include <sys/wait.h>
#include "common.h"

static void play(double hz, double seconds) {
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 48000, 2 };
  pa_simple *s = pa_simple_new(NULL, "kill", PA_STREAM_PLAYBACK, NULL, "p", &spec, NULL, NULL, NULL);
  if (!s) _exit(1);
  static short b[9600];
  long at = 0;
  for (double t = 0; t < seconds; t += 0.1) {
    for (int f = 0; f < 4800; f++, at++) b[2 * f] = b[2 * f + 1] = (short)(6000 * sin(2 * M_PI * hz * at / 48000));
    pa_simple_write(s, b, sizeof b, NULL);
  }
  pa_simple_drain(s, NULL);
  pa_simple_free(s);
}

int main(void) {
  sleep(3);  // the press
  pid_t child = fork();
  if (child == 0) { play(880, 60); _exit(0); }
  pid_t killer = fork();
  if (killer == 0) { sleep(3); kill(child, SIGKILL); _exit(0); }
  play(440, 6);
  int status = 0;
  check("kill.child_ends", waitpid(child, &status, 0) == child && WIFSIGNALED(status), "status %d", status);
  waitpid(killer, &status, 0);
  printf("# done\n");
  return 0;
}
