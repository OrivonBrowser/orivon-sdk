/* The program's side of the command ring (ring.h). Calls lock the ring until they are ended. */
#ifndef ORIVON_RING_CLIENT_H
#define ORIVON_RING_CLIENT_H
#include <stddef.h>
#include "ring.h"

typedef struct orivon_ring orivon_ring;

/* NULL, with one line on stderr, where there is no display to talk to. api is ORIVON_RING_API_*. */
/* `hello` is the library's first word (protocol.h). */
orivon_ring *orivon_ring_open (uint32_t api, const char *hello);
void orivon_ring_close (orivon_ring *ring);

/* Locks the ring and answers where the record's arguments go; `bytes` of them, at most ORIVON_RING_INLINE_MAX
 * plus a few words. NULL once the ring is dead, and then nothing is locked. */
void *orivon_ring_begin (orivon_ring *ring, uint16_t op, uint16_t flags, uint32_t bytes);
/* Publishes the record and unlocks. */
void orivon_ring_end (orivon_ring *ring);
/* For a record with ORIVON_RECORD_SYNC: publishes it and waits for the answer. 0 when answered; the ring stays
 * locked either way, so that the reply area can be read: end with orivon_ring_unlock. */
int orivon_ring_wait (orivon_ring *ring);
void orivon_ring_unlock (orivon_ring *ring);

const void *orivon_ring_reply (orivon_ring *ring);
uint32_t orivon_ring_conn (orivon_ring *ring);
int orivon_ring_direct (orivon_ring *ring);
int orivon_ring_dead (orivon_ring *ring);
/* The error the Worker found at a swap, once; 0 when none. */
uint32_t orivon_ring_take_error (orivon_ring *ring);
/* Says that the program asks for errors in a running frame: each swap looks for them from then on. */
void orivon_ring_ask_errors (orivon_ring *ring);
/* Where nothing the connection draws is seen, sleeps at most `max_ns`, and less if it is seen again: what a driver
 * does to the swaps of a hidden window. Takes no lock. */
void orivon_ring_throttle (orivon_ring *ring, uint64_t max_ns);

/* What carries the ring to the Worker (ring_unix.c; a test puts its own in its place). */
struct orivon_ring_link {
  void *memory;
  int fd;
};
int orivon_ring_link_open (struct orivon_ring_link *link, size_t bytes);
/* Called once the header is filled: hands `memory` to the Worker with the library's first word. */
int orivon_ring_link_send (struct orivon_ring_link *link, const char *hello);
int orivon_ring_link_alive (struct orivon_ring_link *link);
void orivon_ring_link_close (struct orivon_ring_link *link, size_t bytes);
#endif
