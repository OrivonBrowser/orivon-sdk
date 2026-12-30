/* flood-wl <first seed> <seeds>: each seed is a connection that binds the globals the display names and then says random
   requests of them, with files of the wrong kind, lengths that lie, memory shrunk and changed while it is read. */
#include "flood.h"
#include "tables.h"

#define OBJECTS 4096
static struct { uint32_t id; short table; } objects[OBJECTS]; static int count;
static uint32_t next_id, serials[64]; static int serial_count, dead;
static uint32_t queue[16384]; static int queued; static int passed[16], passed_count;
static uint8_t inbox[1 << 16]; static int held;
static uint32_t globals[64][2]; static short global_table[64]; static int global_count;
static struct { int fd; uint8_t *map; size_t size, held; } pools[8];
static int wl_fd;

static short table_of (const char *name) { for (int i = 0; i < TABLES; i++) if (!strcmp (tables[i].name, name)) return i; return -1; }
static void add (uint32_t id, short t) { if (count < OBJECTS && t >= 0) { objects[count].id = id; objects[count].table = t; count++; } }
static void forget (uint32_t id) { for (int i = 0; i < count; i++) if (objects[i].id == id) { objects[i] = objects[--count]; return; } }

static void event (uint32_t id, int opcode, const uint32_t *body, int words) {
  if (id == 1 && opcode == 0) { dead = 1; return; }
  if (id == 1 && opcode == 1 && words) { forget (body[0]); return; }
  if (words >= 4 && opcode == 0 && global_count < 64) { /* registry.global */
    uint32_t len = body[1];
    if (len > 1 && len < 64 && (len + 3) / 4 + 3 == (uint32_t) words) {
      char name[64]; memcpy (name, body + 2, len); name[63] = 0;
      short t = table_of (name);
      if (t >= 0) { globals[global_count][0] = body[0]; globals[global_count][1] = body[words - 1]; global_table[global_count++] = t; return; }
    }
  }
  if (words && serial_count < 64 && opcode < 4) serials[serial_count++] = body[0];
}
static void drain (int wait_ms) {
  for (;;) {
    int n = take (wl_fd, inbox + held, sizeof inbox - held, wait_ms); wait_ms = 0;
    if (n < 0) { dead = 1; return; }
    if (n == 0) return;
    held += n;
    int at = 0;
    while (held - at >= 8) {
      uint32_t head[2]; memcpy (head, inbox + at, 8);
      int size = head[1] >> 16;
      if (size < 8 || size > (int) sizeof inbox) { held = 0; return; }
      if (held - at < size) break;
      event (head[0], head[1] & 0xffff, (uint32_t *) (inbox + at + 8), (size - 8) / 4);
      at += size;
    }
    held -= at; memmove (inbox, inbox + at, held);
  }
}

static void message (uint32_t object, int opcode, const uint32_t *words, int n) {
  if (queued + n + 2 > 16000) return;
  queue[queued++] = object; queue[queued++] = (uint32_t) (8 + n * 4) << 16 | opcode;
  memcpy (queue + queued, words, n * 4); queued += n;
}
static void send_queue (void) {
  size_t size = (size_t) queued * 4, cut = chance (20) ? below (size + 1) : size;
  if (chance (2) && queued) { /* a length that lies */
    int at = below (queued); queue[at] = (queue[at] & 0xffff) | word () << 16;
  }
  if (put (wl_fd, queue, cut, passed, passed_count) < 0) dead = 1;
  else if (cut < size && put (wl_fd, (uint8_t *) queue + cut, size - cut, NULL, 0) < 0) dead = 1;
  for (int i = 0; i < passed_count; i++) close (passed[i]);
  passed_count = queued = 0;
}

static int text (uint32_t *out, const char *s) { int n = strlen (s) + 1; out[0] = n; memset (out + 1, 0, ((n + 3) & ~3)); memcpy (out + 1, s, n); return 1 + (n + 3) / 4; }

static int memory_file (void) {
  int i = below (8);
  if (pools[i].map) { munmap (pools[i].map, pools[i].size); close (pools[i].fd); pools[i].map = 0; }
  size_t size = chance (80) ? 262144 : 4096 * (1 + below (64));
  int fd = memfd_create ("flood", 0);
  if (fd < 0 || ftruncate (fd, size) < 0) return -1;
  uint8_t *map = chance (85) ? mmap (NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0) : MAP_FAILED;
  if (map != MAP_FAILED) { memset (map, 0x80, size); pools[i].map = map; pools[i].fd = fd; pools[i].size = pools[i].held = size; return dup (fd); }
  return fd;
}
static void disturb (void) {
  int i = below (8);
  if (!pools[i].map) return;
  switch (below (5)) {
    case 0: { size_t at = below (pools[i].size / 2); if (at + 4096 <= pools[i].held) memset (pools[i].map + at, below (255), below (4096)); break; }
    case 1: munmap (pools[i].map, pools[i].size); close (pools[i].fd); pools[i].map = 0; break;
    case 2: { size_t to = below (4096); if (!ftruncate (pools[i].fd, to)) pools[i].held = to; break; }
    case 3: if (!ftruncate (pools[i].fd, pools[i].size * 2)) pools[i].held = pools[i].size * 2; break;
    default: { void *m = mremap (pools[i].map, pools[i].size, pools[i].size * 2, MREMAP_MAYMOVE); if (m != MAP_FAILED) { pools[i].map = m; pools[i].size *= 2; } }

  }
}
static int some_file (void) {
  int kind = below (10);
  if (kind < 7) return memory_file ();
  if (kind < 9) { int ends[2]; if (pipe (ends)) return -1; int keep = below (2); close (ends[!keep]); return ends[keep]; }
  return open ("/dev/null", O_RDWR);
}

static uint32_t pick_object (short wanted) {
  int found[64], n = 0;
  for (int i = 0; i < count && n < 64; i++) if (wanted < 0 || objects[i].table == wanted) found[n++] = i;
  if (n && chance (96)) return objects[found[below (n)]].id;
  return chance (30) ? 0 : chance (50) ? word () : count ? objects[below (count)].id : 1;
}

static void request (uint32_t object, int t, int opcode) {
  const struct request *r = &tables[t].requests[opcode];
  uint32_t w[512]; int n = 0, typed = 0; uint32_t made = 0; short made_table = -1;
  if (!strcmp (tables[t].name, "wl_shm_pool") && !strcmp (r->name, "create_buffer") && chance (70)) {
    uint32_t side = 1 + below (64), args[] = { next_id, chance (90) ? 0 : word (), side, 1 + below (64), side * 4, below (2) };
    message (object, opcode, args, 6); add (next_id++, table_of ("wl_buffer")); return;
  }
  for (const char *s = r->sig; *s; s++) {
    if (*s == 'i' || *s == 'u' || *s == 'f') w[n++] = chance (25) && serial_count ? serials[below (serial_count)] : chance (75) ? below (70) : word ();
    else if (*s == 's') { if (chance (5)) w[n++] = word (); else { static char long_text[901]; int len = below (900); memset (long_text, 'a', len); long_text[len] = 0; n += text (w + n, below (2) ? "text/plain" : long_text); } }
    else if (*s == 'a') { if (chance (10)) w[n++] = word (); else { w[n++] = 16; for (int i = 0; i < 4; i++) w[n++] = word (); } }
    else if (*s == 'h') { int fd = some_file (); if (fd >= 0 && passed_count < 16) passed[passed_count++] = fd; else if (fd >= 0) close (fd); }
    else if (*s == 'o') w[n++] = pick_object (r->types[typed++]);
    else { made_table = r->types[typed++]; made = chance (98) ? next_id++ : word (); w[n++] = made; }
  }
  if (chance (1)) w[n++] = word ();
  if (chance (1) && n) n--;
  message (object, opcode, w, n);
  if (made && made_table >= 0 && strcmp (tables[made_table].name, "wl_callback")) add (made, made_table);
}

/* get_registry, every global bound, and a window that shows a buffer. */
static int hello (void) {
  wl_fd = dial (runtime_path ("wayland-0"));
  if (wl_fd < 0) return 0;
  count = global_count = serial_count = held = dead = queued = 0; next_id = 2;
  add (1, table_of ("wl_display"));
  uint32_t reg = next_id++; message (1, 1, &reg, 1); add (reg, table_of ("wl_registry"));
  send_queue (); drain (2000);
  for (int i = 0; i < 20 && !global_count; i++) drain (100);
  for (int i = 0; i < global_count; i++) {
    uint32_t w[24]; int n = 0; w[n++] = globals[i][0]; n += text (w + n, tables[global_table[i]].name);
    uint32_t v = globals[i][1] < (uint32_t) tables[global_table[i]].version ? globals[i][1] : (uint32_t) tables[global_table[i]].version;
    w[n++] = v; w[n++] = next_id; message (reg, 0, w, n); add (next_id++, global_table[i]);
  }
  send_queue ();
  return 1;
}
static uint32_t find (const char *name) { short t = table_of (name); for (int i = 0; i < count; i++) if (objects[i].table == t) return objects[i].id; return 0; }
static void a_window (void) {
  uint32_t comp = find ("wl_compositor"), wm = find ("xdg_wm_base"), s = next_id++;
  if (!comp || !wm) return;
  message (comp, 0, &s, 1); add (s, table_of ("wl_surface"));
  uint32_t x[2] = { next_id++, s }; message (wm, 2, x, 2); add (x[0], table_of ("xdg_surface"));
  uint32_t top = next_id++; message (x[0], 1, &top, 1); add (top, table_of ("xdg_toplevel"));
  message (s, 6, NULL, 0); send_queue ();
}

int main (int argc, char **argv) {
  uint32_t first = argc > 1 ? atoi (argv[1]) : 1, seeds = argc > 2 ? atoi (argv[2]) : 20;
  setvbuf (stdout, NULL, _IOLBF, 0);
  int connections = 0, refused = 0, ended = 0, messages = 0;
  for (uint32_t seed = first; seed < first + seeds; seed++) {
    reseed (seed);
    for (int tries = 0; tries < 3; tries++) {
      if (!hello ()) { refused++; usleep (20000); break; }
      connections++;
      a_window ();
      for (int round = 0; round < 60 && !dead; round++) {
        for (int i = below (12); i >= 0; i--) {
          if (!count) break;
          int at = below (count), t = objects[at].table;
          if (!tables[t].count) continue;
          if ((t == table_of ("wl_display") || t == table_of ("wl_registry")) && !chance (2)) continue;
          int op = below (tables[t].count);
          if (tables[t].requests[op].name[0] == 'd' && !strcmp (tables[t].requests[op].name, "destroy") && chance (60)) continue;
          request (objects[at].id, t, op); messages++;
        }
        send_queue (); disturb (); drain (chance (5) ? 2 : 0);
      }
      ended += dead;
      close (wl_fd);
    }
  }
  printf ("flood wl: seeds %u, connections %d, ended by the display %d, refused %d, requests %d\n", seeds, connections, ended, refused, messages);
  return 0;
}
