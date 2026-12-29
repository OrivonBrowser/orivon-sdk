/* The driver's use of the command ring (../ring_client.h): one connection for the program. */
#include <stdarg.h>
#include <stdatomic.h>
#include <stdio.h>
#include <time.h>
#include "ovk.h"
#include "../protocol.h"
#include "../ring_client.h"

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static orivon_ring *ring;
static int failed;
static uint32_t next_id = 1;

void ovk_log(const char *fmt, ...) {
  va_list ap;
  va_start(ap, fmt);
  fputs("orivon vulkan: ", stderr);
  vfprintf(stderr, fmt, ap);
  fputc('\n', stderr);
  va_end(ap);
}
void ovk_once(int *said, const char *what) {
  if (!__atomic_exchange_n(said, 1, __ATOMIC_RELAXED)) ovk_log("not supported: %s", what);
}
uint32_t ovk_new_id(void) { return __atomic_fetch_add(&next_id, 1, __ATOMIC_RELAXED); }
uint32_t ovk_conn(void) { return ring ? orivon_ring_conn(ring) : 0; }
void ovk_throttle(uint64_t timeout_ns) { orivon_ring_throttle(ring, timeout_ns < 1000000000u ? timeout_ns : 1000000000u); }

int ovk_ring_open(void) {
  pthread_mutex_lock(&lock);
  if (!ring && !failed) {
    ring = orivon_ring_open(ORIVON_RING_API_VK, ORIVON_VK_HELLO);
    if (ring && !orivon_ring_direct(ring)) {
      ovk_log("the display cannot read this program's memory");
      orivon_ring_close(ring);
      ring = 0;
    }
    failed = !ring;
  }
  int ok = ring != 0;
  pthread_mutex_unlock(&lock);
  return ok ? 0 : -1;
}

static int send(uint16_t op, uint16_t flags, const uint32_t *words, uint32_t n) {
  if (n * 4 > ORIVON_RING_INLINE_MAX) { ovk_log("a record of %u bytes is too large", n * 4); return -1; }
  void *at = orivon_ring_begin(ring, op, flags, n * 4);
  if (!at) return -1;
  if (n) memcpy(at, words, n * 4);
  return 0;
}

void ovk_flush(void) {
  uint32_t reply = 1;
  ovk_call(OP_PING, 0, 0, &reply, sizeof reply);
}

void ovk_send(uint16_t op, const uint32_t *words, uint32_t n) {
  if (ring && !send(op, 0, words, n)) orivon_ring_end(ring);
}

VkResult ovk_call(uint16_t op, const uint32_t *words, uint32_t n, void *reply, size_t reply_bytes) {
  memset(reply, 0, reply_bytes);
  if (!ring || send(op, ORIVON_RECORD_SYNC, words, n)) return VK_ERROR_DEVICE_LOST;
  int lost = orivon_ring_wait(ring);
  if (!lost) memcpy(reply, orivon_ring_reply(ring), reply_bytes);
  orivon_ring_unlock(ring);
  return lost ? VK_ERROR_DEVICE_LOST : VK_SUCCESS;
}

/* The words of wire.h: ORIVON_VK_STATUS_*. */
static _Atomic uint32_t *status_word(int which) {
  const uint8_t *reply = orivon_ring_reply(ring);
  return (_Atomic uint32_t *)(reply + (ORIVON_VK_STATUS_AT - ORIVON_RING_REPLY_AT)) + which;
}
int ovk_lost(void) {
  if (!ring) return 1;
  const uint8_t *base = (const uint8_t *)orivon_ring_reply(ring) - ORIVON_RING_REPLY_AT;
  return atomic_load(status_word(ORIVON_VK_STATUS_LOST)) || orivon_ring_dead(ring)
      || atomic_load((_Atomic uint32_t *)(base + ORIVON_RING_H_STATE)) == ORIVON_RING_DEAD;
}
int ovk_completed(uint32_t serial) {
  return !serial || (ring && (int32_t)(atomic_load(status_word(ORIVON_VK_STATUS_COMPLETED)) - serial) >= 0);
}

static uint64_t nanoseconds(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint64_t)t.tv_sec * 1000000000u + (uint64_t)t.tv_nsec;
}

void ovk_pause(uint64_t ns) {
  static int never;
  __builtin_wasm_memory_atomic_wait32(&never, 0, (long long)(ns < 1000000 ? ns : 1000000));
}

VkResult ovk_wait(uint32_t serial, uint64_t timeout_ns) {
  const uint64_t slice = 100000000u;
  uint64_t start = 0;
  for (unsigned slices = 1;; slices++) {
    uint32_t seen = ring ? atomic_load(status_word(ORIVON_VK_STATUS_COMPLETED)) : 0;
    if (ovk_completed(serial)) return ovk_lost() ? VK_ERROR_DEVICE_LOST : VK_SUCCESS;
    if (ovk_lost()) return VK_ERROR_DEVICE_LOST;
    if (!timeout_ns) return VK_TIMEOUT;
    uint64_t now = nanoseconds();
    if (!start) start = now;
    if (now - start >= timeout_ns) return VK_TIMEOUT;
    uint64_t left = timeout_ns - (now - start);
    __builtin_wasm_memory_atomic_wait32((int *)status_word(ORIVON_VK_STATUS_COMPLETED), (int)seen, (long long)(left < slice ? left : slice));
    /* A display that has gone writes nothing: after five quiet seconds it is asked. */
    if (slices % 50 == 0) {
      uint32_t reply = 1;
      if (ovk_call(OP_PING, 0, 0, &reply, sizeof reply) != VK_SUCCESS) return VK_ERROR_DEVICE_LOST;
    }
  }
}
