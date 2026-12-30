/* limit-mem: shared memory of a program, and a pipe nobody reads. */
#define _GNU_SOURCE
#include "limit.h"
#include <errno.h>
#include <fcntl.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#define PIECE (16 << 20)
static int shared (void) {
  int fd[64]; void *at[64]; int n = 0;
  for (; n < 64; n++) {
    fd[n] = memfd_create ("x", 0); if (fd[n] < 0) break;
    if (ftruncate (fd[n], PIECE) != 0) { printf ("ftruncate: %s\n", strerror (errno)); close (fd[n]); break; }
    at[n] = mmap (NULL, PIECE, PROT_READ | PROT_WRITE, MAP_SHARED, fd[n], 0);
    if (at[n] == MAP_FAILED) { printf ("mmap: %s\n", strerror (errno)); close (fd[n]); break; }
    memset (at[n], 1, PIECE);
  }
  for (int i = 0; i < n; i++) { munmap (at[i], PIECE); close (fd[i]); }
  return n * (PIECE >> 20);
}
static int pipefull (void) {
  int p[2]; if (pipe (p) != 0) return -1;
  fcntl (p[1], F_SETFL, O_NONBLOCK);
  static char b[4096]; long n = 0; ssize_t w;
  while (n < (64 << 20) && (w = write (p[1], b, sizeof b)) > 0) n += w;
  if (errno != EAGAIN) printf ("pipe: %s\n", strerror (errno));
  close (p[0]); close (p[1]);
  return (int) (n >> 10);
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  int a = shared (), b = shared ();
  judge ("H039", "MiB of shared memory", a, b, 128, 256);
  a = pipefull (); b = pipefull ();
  judge ("H013", "KiB a pipe takes unread", a, b, 4, 1088);
  return 0;
}
