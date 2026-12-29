// The ways a program ends or misbehaves, chosen by its first argument: what the person reads is judged by life.test.ts.
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main (int argc, char **argv) {
  const char *how = argc > 1 ? argv[1] : "exit0";
  if (strcmp (how, "deep")) printf ("life %s\n", how);
  fflush (stdout);
  if (!strcmp (how, "exit0")) return 0;
  if (!strcmp (how, "exit3")) { fprintf (stderr, "cannot go on: no such thing\n"); return 3; }
  if (!strcmp (how, "abort")) { fprintf (stderr, "about to abort\n"); abort (); }
  if (!strcmp (how, "segv")) { volatile int *none = (int *) -16; return *none; }
  if (!strcmp (how, "div0")) { volatile int zero = 0; return 7 / zero; }
  if (!strcmp (how, "kill")) { raise (SIGKILL); return 0; }
  if (!strcmp (how, "term")) { raise (SIGTERM); return 0; }
  if (!strcmp (how, "flood")) { for (int i = 1; i <= 1000000; i++) printf ("line %d\n", i); printf ("flood done\n"); return 0; }
  if (!strcmp (how, "floodfast")) { for (int i = 1; i <= 5000; i++) { fprintf (stderr, "err %d\n", i); } return 4; }
  if (!strcmp (how, "loop")) { for (volatile unsigned long n = 0;; n++) ; }
  if (!strcmp (how, "deep")) { static int (*volatile again) (int, char **) = main; volatile char pad[4096]; pad[0] = 1; return pad[0] + again (argc, argv) + pad[1]; }
  if (!strcmp (how, "noline")) { printf ("no newline at the end"); return 0; }
  if (!strcmp (how, "nothing")) { for (;;) pause (); }
  if (!strcmp (how, "tick")) for (int i = 1;; i++) { printf ("tick %d\n", i); fflush (stdout); usleep (500000); }
  return 64;
}
