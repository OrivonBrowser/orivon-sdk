#define _GNU_SOURCE
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ring_client.h"

/* A wait is cut in slices, so that a display that has gone is noticed. */
#define SLICE_NS 100000000ll
#define SLICES_TO_OPEN 100

struct orivon_ring {
  pthread_mutex_t lock;
  struct orivon_ring_link link;
  uint8_t *base, *data;
  uint32_t head, issued, pending_bytes, pending_sync, dead;
};

#define WORD(ring, at) ((_Atomic uint32_t *) ((ring)->base + (at)))

static void wait_word (orivon_ring *r, uint32_t at, uint32_t seen) {
  __builtin_wasm_memory_atomic_wait32 ((int *) (r->base + at), (int) seen, SLICE_NS);
}

static void wake_server (orivon_ring *r, uint32_t at) {
  if (atomic_exchange (WORD (r, ORIVON_RING_H_SERVER_ASLEEP), 0))
    __builtin_wasm_memory_atomic_notify ((int *) (r->base + at), 1);
}

static int check_dead (orivon_ring *r) {
  if (!r->dead && (atomic_load (WORD (r, ORIVON_RING_H_STATE)) == ORIVON_RING_DEAD || !orivon_ring_link_alive (&r->link))) {
    r->dead = 1;
    fprintf (stderr, "orivon-gpu: the display ended the graphics connection; no more is drawn\n");
  }
  return r->dead;
}

orivon_ring *orivon_ring_open (uint32_t api, const char *hello) {
  orivon_ring *r = calloc (1, sizeof *r);
  if (!r || orivon_ring_link_open (&r->link, ORIVON_RING_FILE_BYTES) != 0) { free (r); return NULL; }
  pthread_mutex_init (&r->lock, NULL);
  r->base = r->link.memory;
  r->data = r->base + ORIVON_RING_DATA_AT;
  memset (r->base, 0, ORIVON_RING_HEADER_BYTES);
  *WORD (r, ORIVON_RING_H_MAGIC) = ORIVON_RING_MAGIC;
  *WORD (r, ORIVON_RING_H_VERSION) = ORIVON_RING_VERSION;
  *WORD (r, ORIVON_RING_H_API) = api;
  *WORD (r, ORIVON_RING_H_BYTES) = ORIVON_RING_BYTES;
  *WORD (r, ORIVON_RING_H_SELF) = (uint32_t) (uintptr_t) r->base;
  if (orivon_ring_link_send (&r->link, hello) != 0) goto fail;
  for (int i = 0; i < SLICES_TO_OPEN; i++) {
    uint32_t state = atomic_load (WORD (r, ORIVON_RING_H_STATE));
    if (state == ORIVON_RING_READY) return r;
    if (state == ORIVON_RING_DEAD || !orivon_ring_link_alive (&r->link)) break;
    wait_word (r, ORIVON_RING_H_STATE, state);
  }
fail:
  fprintf (stderr, "orivon-gpu: the display did not take the graphics connection (its console says why; "
    "a page older than the program does this: update orivon-sdk and build the site again)\n");
  orivon_ring_close (r);
  return NULL;
}

void orivon_ring_close (orivon_ring *r) {
  if (!r) return;
  orivon_ring_link_close (&r->link, ORIVON_RING_FILE_BYTES);
  pthread_mutex_destroy (&r->lock);
  free (r);
}

/* Waits until `need` bytes are free. */
static int room (orivon_ring *r, uint32_t need) {
  for (;;) {
    uint32_t tail = atomic_load (WORD (r, ORIVON_RING_H_TAIL));
    if (ORIVON_RING_BYTES - (r->head - tail) >= need) return 0;
    atomic_store (WORD (r, ORIVON_RING_H_CLIENT_ASLEEP), 1);
    if (atomic_load (WORD (r, ORIVON_RING_H_TAIL)) == tail) wait_word (r, ORIVON_RING_H_TAIL, tail);
    atomic_store (WORD (r, ORIVON_RING_H_CLIENT_ASLEEP), 0);
    if (check_dead (r)) return -1;
  }
}

static void publish (orivon_ring *r, uint32_t bytes) {
  r->head += bytes;
  atomic_store (WORD (r, ORIVON_RING_H_HEAD), r->head);
  wake_server (r, ORIVON_RING_H_HEAD);
}

void *orivon_ring_begin (orivon_ring *r, uint16_t op, uint16_t flags, uint32_t bytes) {
  uint32_t total = (sizeof (struct orivon_record) + bytes + 7u) & ~7u;
  if (!r || total > ORIVON_RING_BYTES / 2) return NULL;
  pthread_mutex_lock (&r->lock);
  uint32_t at = r->head & (ORIVON_RING_BYTES - 1), end = ORIVON_RING_BYTES - at;
  if (r->dead) goto fail;
  if (total > end) {
    if (room (r, end) != 0) goto fail;
    struct orivon_record *pad = (void *) (r->data + at);
    *pad = (struct orivon_record) { ORIVON_OP_PAD, 0, end };
    publish (r, end);
    at = 0;
  }
  if (room (r, total) != 0) goto fail;
  struct orivon_record *rec = (void *) (r->data + at);
  *rec = (struct orivon_record) { op, flags, total };
  r->pending_bytes = total;
  r->pending_sync = flags & ORIVON_RECORD_SYNC;
  return rec + 1;
fail:
  pthread_mutex_unlock (&r->lock);
  return NULL;
}

void orivon_ring_end (orivon_ring *r) {
  publish (r, r->pending_bytes);
  pthread_mutex_unlock (&r->lock);
}

int orivon_ring_wait (orivon_ring *r) {
  uint32_t want = ++r->issued;
  publish (r, r->pending_bytes);
  for (;;) {
    uint32_t done = atomic_load (WORD (r, ORIVON_RING_H_DONE));
    if ((int32_t) (done - want) >= 0) return 0;
    wait_word (r, ORIVON_RING_H_DONE, done);
    if (atomic_load (WORD (r, ORIVON_RING_H_DONE)) == done && check_dead (r)) return -1;
  }
}

uint32_t orivon_ring_take_error (orivon_ring *r) {
  return r && !r->dead ? atomic_exchange (WORD (r, ORIVON_RING_H_ERROR), 0) : 0;
}

void orivon_ring_ask_errors (orivon_ring *r) {
  if (r && !r->dead) atomic_store (WORD (r, ORIVON_RING_H_ASKS), 1);
}

void orivon_ring_unlock (orivon_ring *r) { pthread_mutex_unlock (&r->lock); }
const void *orivon_ring_reply (orivon_ring *r) { return r->base + ORIVON_RING_REPLY_AT; }
uint32_t orivon_ring_conn (orivon_ring *r) { return atomic_load (WORD (r, ORIVON_RING_H_CONN)); }
int orivon_ring_direct (orivon_ring *r) { return atomic_load (WORD (r, ORIVON_RING_H_FLAGS)) & ORIVON_RING_DIRECT; }
int orivon_ring_dead (orivon_ring *r) { return !r || r->dead; }
void orivon_ring_throttle (orivon_ring *r, uint64_t max_ns) {
  if (!r || r->dead || !max_ns || !atomic_load (WORD (r, ORIVON_RING_H_UNSEEN))) return;
  __builtin_wasm_memory_atomic_wait32 ((int *) (r->base + ORIVON_RING_H_UNSEEN), 1, (long long) max_ns);
}
