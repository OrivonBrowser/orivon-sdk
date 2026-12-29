// The stand-in for gpu/ring_unix.c: the ring is a block of the program's memory, and the test page's
// display Worker is told where it lies. The futexes and the direct reads are the real ones.
#include <stdlib.h>
#include <string.h>
#include "ring_client.h"

__attribute__((import_module("env"), import_name("orivon_test_gpu"))) void orivon_test_gpu(void *ring);

int orivon_ring_link_open(struct orivon_ring_link *link, size_t bytes) {
  if (posix_memalign(&link->memory, 65536, bytes)) return -1;
  memset(link->memory, 0, bytes);
  link->fd = 0;
  return 0;
}
static void *sent;
int orivon_ring_link_send(struct orivon_ring_link *link, const char *api) {
  (void)api;
  orivon_test_gpu(link->memory);
  sent = link->memory;
  return 0;
}
int orivon_ring_link_alive(struct orivon_ring_link *link) { (void)link; return 1; }
void orivon_ring_link_close(struct orivon_ring_link *link, size_t bytes) { (void)link; (void)bytes; }
