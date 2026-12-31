/* aim: a program that names objects it never made. For each id 2 to 40, 0xff000000 to 0xff000005 and a few requests of
   each, it opens a connection of its own, asks, and reads what the display says. "invalid_object" (wl_display.error 0) is
   what libwayland answers. A program beside it must keep its window, its title and its keys. */
#include "flood.h"
static uint32_t word_at (const uint8_t *p) { uint32_t v; memcpy (&v, p, 4); return v; }
/* 1: ended with invalid_object, 0: went on, -1: another end, -2: not let in. */
static int aim (const char *path, uint32_t id, int opcode, int words) {
  int fd = dial (path); if (fd < 0) return -2;
  uint32_t out[16] = { 0 }; int size = 8 + words * 4;
  out[0] = id; out[1] = (uint32_t) size << 16 | opcode;
  for (int i = 0; i < words; i++) out[2 + i] = i == 0 ? 3 : 0;
  int at = size / 4;
  out[at++] = 1; out[at++] = 12u << 16; out[at++] = 100;            /* wl_display.sync, answered only by a connection that goes on */
  int said = -1; static uint8_t in[4096]; int have = 0;
  if (put (fd, out, at * 4, NULL, 0) < 0) said = -1;
  for (int i = 0; i < 40; i++) {
    int n = take (fd, in + have, sizeof in - have, 250);
    if (n < 0) break;
    have += n;
    int p = 0;
    for (; p + 8 <= have && p + (int) (word_at (in + p + 4) >> 16) <= have; p += word_at (in + p + 4) >> 16) {
      uint32_t who = word_at (in + p), what = word_at (in + p + 4) & 0xffff;
      if (who == 1 && what == 0) said = word_at (in + p + 12) == 0 ? 1 : -1;
      if (who == 100) said = 0;
      if ((word_at (in + p + 4) >> 16) < 8) { p = have; break; }
    }
    if (said >= 0) break;
  }
  close (fd);
  return said;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  const char *name = getenv ("WAYLAND_DISPLAY"); char path[200];
  if (name && *name == '/') snprintf (path, sizeof path, "%s", name); else snprintf (path, sizeof path, "%s", runtime_path (name ? name : "wayland-0"));
  int invalid = 0, on = 0, other = 0, out = 0;
  for (int k = 0; k < 45; k++) for (int opcode = 0; opcode < 6; opcode++) {
    uint32_t id = k < 39 ? 2 + k : 0xff000000u + (k - 39);
    int r = aim (path, id, opcode, opcode ? 1 + opcode % 3 : 0);
    if (r == 1) invalid++; else if (r == 0) on++; else if (r == -2) out++; else { other++; printf ("aim: id %x opcode %d ended otherwise\n", id, opcode); }
  }
  printf ("%s H041 270 requests to objects of others: invalid_object %d, went on %d, other %d, not let in %d\n", invalid == 270 ? "ok" : "not ok", invalid, on, other, out);
  return 0;
}
