/* flood-gpu <first seed> <seeds> [vk]: each seed is a ring on the graphics socket that the program fills with random records:
   sizes that lie, numbers at the edges, addresses anywhere in its memory, a header rewritten under the decoder. */
#include "flood.h"
#include <sched.h>
#include <stdatomic.h>
#include "protocol.h"

#define RING_BYTES (1u << 20)
#define DATA_AT (4096 + 65536)
#define FILE_BYTES (DATA_AT + RING_BYTES)
#define W(at) ((_Atomic uint32_t *) (base + (at)))

static uint8_t *base; static int fd_ring, sock;

static uint32_t argument (void) {
  uint32_t k = below (10);
  if (k < 3) return below (64);
  if (k < 4) return (uint32_t) (uintptr_t) base + below (FILE_BYTES);
  if (k < 5) return 0xffffffffu - below (3);
  return word ();
}
static int open_ring (const char *hello, uint32_t api) {
  const char *path = getenv ("ORIVON_GPU");
  sock = dial (path ? path : runtime_path ("orivon-gpu-0"));
  if (sock < 0) return 0;
  fd_ring = memfd_create ("ring", 0);
  if (fd_ring < 0 || ftruncate (fd_ring, FILE_BYTES)) return 0;
  base = mmap (NULL, FILE_BYTES, PROT_READ | PROT_WRITE, MAP_SHARED, fd_ring, 0);
  if (base == MAP_FAILED) return 0;
  *W (0) = 0x5550474f; *W (4) = 2; *W (8) = api; *W (12) = RING_BYTES; *W (16) = (uint32_t) (uintptr_t) base;
  if (chance (8)) *W (below (6) * 4) = word ();
  if (put (sock, hello, strlen (hello), &fd_ring, 1) < 0) return 0;
  for (int i = 0; i < 300; i++) {
    if (atomic_load (W (196)) == 1) return 1;
    char c[64];
    if (take (sock, c, sizeof c, 10) < 0 || atomic_load (W (196)) == 2) return 0;
  }
  return 0;
}
static void close_ring (void) { close (sock); close (fd_ring); if (base != MAP_FAILED) munmap (base, FILE_BYTES); }
static int gone (void) { char c[64]; return atomic_load (W (196)) == 2 || take (sock, c, sizeof c, 0) < 0; }

int main (int argc, char **argv) {
  uint32_t first = argc > 1 ? atoi (argv[1]) : 1, seeds = argc > 2 ? atoi (argv[2]) : 20;
  int vk = argc > 3 && !strcmp (argv[3], "vk");
  setvbuf (stdout, NULL, _IOLBF, 0);
  int opened = 0, refused = 0, ended = 0; long records = 0;
  for (uint32_t seed = first; seed < first + seeds; seed++) {
    reseed (seed);
    if (!open_ring (vk ? ORIVON_VK_HELLO : ORIVON_GL_HELLO, vk ? 2 : 1)) { refused++; close_ring (); continue; }
    opened++;
    uint32_t head = 0; int dead = 0;
    for (int i = 0; i < 400 && !dead; i++) {
      uint32_t n = chance (90) ? below (10) : below (200), bytes = (8 + n * 4 + 7) & ~7u, at = head % RING_BYTES;
      if (at + bytes > RING_BYTES) { uint32_t *p = (uint32_t *) (base + DATA_AT + at); p[0] = 0; p[1] = RING_BYTES - at; head += RING_BYTES - at; at = 0; }
      for (int spin = 0; RING_BYTES - (head - atomic_load (W (128))) < bytes && spin < 200; spin++) usleep (5000);
      uint32_t *rec = (uint32_t *) (base + DATA_AT + at);
      uint32_t op = vk ? below (24) : below (330);
      rec[0] = op | (chance (15) ? 1u : 0) << 16; rec[1] = bytes;
      for (uint32_t a = 0; a < (bytes - 8) / 4; a++) rec[2 + a] = argument ();
      if (chance (1)) rec[1] = argument ();
      head += bytes; records++;
      atomic_store (W (64), chance (99) ? head : head + argument ()); if (atomic_exchange (W (68), 0)) __builtin_wasm_memory_atomic_notify ((int *) (base + 64), 1);
      if (chance (1)) *W (below (60) * 4) = argument ();
      if (chance (3)) { rec[1] = argument (); rec[0] = argument (); }
      if (chance (20)) { dead = gone (); }
      if (chance (5)) usleep (1000);
    }
    usleep (20000);
    ended += gone ();
    if (chance (30)) { munmap (base, FILE_BYTES); base = MAP_FAILED; }
    close_ring ();
  }
  printf ("flood %s: seeds %u, rings %d, ended by the display %d, refused %d, records %ld\n", vk ? "vk" : "gl", seeds, opened, ended, refused, records);
  return 0;
}
