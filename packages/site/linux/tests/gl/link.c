/* In place of ring_unix.c: the harness is told where the ring is, with no socket and no memory file. */
#include <stdlib.h>
#include "ring_client.h"
__attribute__ ((import_module ("orivon_test"), import_name ("ring"))) void orivon_test_ring (void *memory, int bytes);
static size_t size;
int orivon_ring_link_open (struct orivon_ring_link *link, size_t bytes) {
  link->memory = aligned_alloc (4096, bytes), link->fd = 0, size = bytes;
  return link->memory ? 0 : -1;
}
int orivon_ring_link_send (struct orivon_ring_link *link, const char *api) { (void) api; orivon_test_ring (link->memory, (int) size); return 0; }
int orivon_ring_link_alive (struct orivon_ring_link *link) { (void) link; return 1; }
void orivon_ring_link_close (struct orivon_ring_link *link, size_t bytes) { (void) bytes, free (link->memory); }
