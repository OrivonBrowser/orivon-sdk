// Counts its runs in a file below HOME and says the count: what a program's saved settings or game are to a site.
// Built as: wasixcc -O2 save.c -o save.wasm
#include <stdio.h>
#include <stdlib.h>

int main (void) {
  char path[512];
  snprintf (path, sizeof path, "%s/runs", getenv ("HOME") ? getenv ("HOME") : "/tmp");
  int runs = 0;
  FILE *file = fopen (path, "r");
  if (file) { if (fscanf (file, "%d", &runs) != 1) runs = 0; fclose (file); }
  if (!(file = fopen (path, "w"))) { perror (path); return 1; }
  fprintf (file, "%d\n", ++runs);
  if (fclose (file)) { perror (path); return 1; }
  printf ("saved %d in %s\n", runs, path);
  return 0;
}
