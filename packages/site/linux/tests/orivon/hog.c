// A program that takes 3 GiB in pieces and writes every page of it, then says how far it came and keeps it. Built as:
// wasixcc -O2 -Wl,--max-memory=4294967296 hog.c -o hog.wasm
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define PIECE (64 << 20)
#define PIECES 48

int main (void) {
  static void *held[PIECES];
  int n = 0;
  for (; n < PIECES; n++) {
    if (!(held[n] = malloc (PIECE))) break;
    memset (held[n], n + 1, PIECE);
    if (n % 8 == 7) { printf ("holds %d MiB\n", (n + 1) * 64); fflush (stdout); }
  }
  int good = 0;
  for (int i = 0; i < n; i++) good += ((unsigned char *) held[i])[PIECE - 1] == i + 1;
  printf ("end at %d MiB, %d of %d pieces read back\n", n * 64, good, n);
  fflush (stdout);
  for (;;) pause ();
}
