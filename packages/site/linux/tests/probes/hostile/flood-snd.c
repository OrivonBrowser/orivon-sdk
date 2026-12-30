/* flood-snd <first seed> <seeds>: each seed is a connection to the sound server that says random packets of the native
   protocol: commands with tag structures that do not fit them, lengths and channels that lie, sample data for no stream. */
#include "flood.h"

static uint8_t out[1 << 17]; static int at;
static void b8 (uint32_t v) { if (at < (int) sizeof out) out[at++] = v; }
static void b32 (uint32_t v) { b8 (v >> 24); b8 (v >> 16); b8 (v >> 8); b8 (v); }
static void tag (char t) { b8 (t); }
static void value (void) {
  static const char tags[] = "tNLRraxx10TmvPVf";
  char t = tags[below (sizeof tags - 1)];
  tag (t);
  switch (t) {
    case 't': { int n = chance (5) ? 70000 : below (40); while (n--) b8 ('a' + below (26)); if (!chance (3)) b8 (0); break; }
    case 'L': case 'V': b32 (word ()); break;
    case 'R': case 'r': b32 (word ()); b32 (word ()); break;
    case 'a': b8 (below (16)); b8 (chance (80) ? 1 + below (8) : below (256)); b32 (chance (70) ? 44100 : word ()); break;
    case 'x': { uint32_t n = chance (80) ? below (300) : word (); b32 (n); for (uint32_t i = 0; i < n && i < 400; i++) b8 (below (256)); break; }
    case 'T': b32 (word ()); b32 (word ()); break;
    case 'm': case 'v': { int n = chance (80) ? 1 + below (8) : below (256); b8 (n); for (int i = 0; i < n; i++) if (t == 'm') b8 (below (60)); else b32 (word ()); break; }
    case 'P': for (int i = below (6); i; i--) { tag ('t'); for (int n = 1 + below (10); n; n--) b8 ('a' + below (26)); b8 (0); uint32_t len = chance (80) ? below (80) : word (); tag ('L'); b32 (len); tag ('x'); b32 (len); for (uint32_t k = 0; k < len && k < 100; k++) b8 (0); } tag ('N'); break;
    case 'f': tag ('B'); b8 (below (256)); tag ('P'); tag ('N'); break;
  }
}
/* A packet: the descriptor of 20 bytes and its payload. */
static int packet (int fd, uint32_t channel, int command) {
  at = 20;
  if (channel == 0xffffffffu) {
    tag ('L'); b32 (command); tag ('L'); b32 (below (100));
    if (command == 8) { tag ('L'); b32 (chance (80) ? 35 : word ()); tag ('x'); b32 (256); for (int i = 0; i < 256; i++) b8 (0); }
    else for (int i = below (14); i; i--) value ();
  } else for (int n = below (chance (90) ? 4096 : 70000); n; n--) b8 (below (256));
  uint32_t length = chance (1) ? word () : at - 20, flags = chance (3) ? word () : 0, offset = chance (5) ? word () : 0;
  int end = at; at = 0;
  b32 (length); b32 (channel); b32 (offset ? word () : 0); b32 (offset); b32 (flags);
  at = end;
  int cut = chance (10) ? below (at) : at;
  if (put (fd, out, cut, NULL, 0) < 0) return 0;
  return cut == at || put (fd, out + cut, at - cut, NULL, 0) >= 0;
}
int main (int argc, char **argv) {
  uint32_t first = argc > 1 ? atoi (argv[1]) : 1, seeds = argc > 2 ? atoi (argv[2]) : 20;
  setvbuf (stdout, NULL, _IOLBF, 0);
  int opened = 0, refused = 0, ended = 0; long packets = 0;
  static uint8_t back[1 << 16];
  const char *s = getenv ("PULSE_SERVER");
  for (uint32_t seed = first; seed < first + seeds; seed++) {
    reseed (seed);
    int fd = dial (s && !strncmp (s, "unix:", 5) ? s + 5 : runtime_path ("pulse/native"));
    if (fd < 0) { refused++; usleep (20000); continue; }
    opened++;
    int dead = 0;
    dead |= !packet (fd, 0xffffffffu, 8); dead |= !packet (fd, 0xffffffffu, 9);
    if (chance (60)) dead |= !packet (fd, 0xffffffffu, 3 + 0 * below (2));
    for (int i = 0; i < 300 && !dead; i++) {
      int cmd = below (110);
      dead = !packet (fd, chance (80) ? 0xffffffffu : below (6), cmd); packets++;
      for (;;) { int n = take (fd, back, sizeof back, 0); if (n < 0) dead = 1; if (n <= 0) break; }
      if (chance (3)) usleep (1000);
    }
    ended += dead;
    close (fd);
  }
  printf ("flood snd: seeds %u, connections %d, ended by the server %d, refused %d, packets %ld\n", seeds, opened, ended, refused, packets);
  return 0;
}
