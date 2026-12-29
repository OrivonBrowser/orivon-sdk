// A program that saves over and over, the safe way: a new file beside the old one, then a rename. At its start it reads what is
// there, and says whether it is one whole save or a torn one. Built as: wasixcc -O2 keep.c -o keep.wasm
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define SIZE (8 << 20)

int main (void) {
  char path[512], next[520];
  const char *home = getenv ("HOME") ? getenv ("HOME") : "/tmp";
  snprintf (path, sizeof path, "%s/kept", home);
  snprintf (next, sizeof next, "%s.new", path);
  unsigned char *data = malloc (SIZE);
  if (!data) return 1;
  int saves = 0;
  FILE *file = fopen (path, "r");
  if (file) {
    size_t got = fread (data, 1, SIZE, file);
    fclose (file);
    size_t same = 1;
    while (same < got && data[same] == data[0]) same++;
    if (got != SIZE || same != SIZE) { printf ("torn: %zu bytes, %zu alike\n", got, same); return 1; }
    saves = data[0];
    printf ("found save %d whole\n", saves);
  } else printf ("found nothing\n");
  fflush (stdout);
  for (;;) {
    saves = saves % 250 + 1;
    memset (data, saves, SIZE);
    if (!(file = fopen (next, "w")) || fwrite (data, 1, SIZE, file) != SIZE || fclose (file) || rename (next, path)) { perror (path); return 1; }
    printf ("saved %d\n", saves);
    fflush (stdout);
    usleep (50000);
  }
}
