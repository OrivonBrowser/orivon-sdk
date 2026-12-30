/* flood-bus <first seed> <seeds>: each seed is a connection to the session bus that says random messages: calls of the
   driver and of the portals with bodies that do not fit their signatures, headers and lengths that lie, halves. */
#include "flood.h"

static uint8_t out[1 << 16]; static int at;
static void b8 (uint32_t v) { if (at < (int) sizeof out - 16) out[at++] = v; }
static void pad (int to) { while (at % to) b8 (0); }
static void b32 (uint32_t v) { pad (4); b8 (v); b8 (v >> 8); b8 (v >> 16); b8 (v >> 24); }
static void str (const char *s) { b32 (strlen (s)); while (*s) b8 (*s++); b8 (0); }
static void sig (const char *s) { b8 (strlen (s)); while (*s) b8 (*s++); b8 (0); }
static void field (int code, const char *type, const char *s) { pad (8); b8 (code); sig (type); if (*type == 'g') sig (s); else str (s); }

static const char *names[] = { "org.freedesktop.DBus", "org.freedesktop.portal.Desktop", "org.freedesktop.Notifications", ":1.0", ":1.1", "org.a11y.Bus", "x.y" };
static const char *paths[] = { "/org/freedesktop/DBus", "/org/freedesktop/portal/desktop", "/org/freedesktop/Notifications", "/", "/a/b" };
static const char *faces[] = { "org.freedesktop.DBus", "org.freedesktop.DBus.Properties", "org.freedesktop.portal.FileChooser", "org.freedesktop.portal.OpenURI", "org.freedesktop.portal.Settings", "org.freedesktop.portal.Notification", "org.freedesktop.Notifications", "org.freedesktop.DBus.Introspectable" };
static const char *members[] = { "Hello", "RequestName", "ReleaseName", "AddMatch", "RemoveMatch", "ListNames", "GetNameOwner", "NameHasOwner", "StartServiceByName", "BecomeMonitor", "Get", "GetAll", "Set", "OpenFile", "SaveFile", "SaveFiles", "OpenURI", "Read", "ReadAll", "AddNotification", "Notify", "CloseNotification", "Introspect", "Ping", "GetConnectionUnixProcessID", "UpdateActivationEnvironment" };
static const char *sigs[] = { "s", "su", "ssa{sv}", "a{sv}", "as", "ss", "ssv", "susssasa{sv}i", "u", "", "ha{sv}", "aay", "v", "(ii)" };
#define PICK(a) a[below (sizeof a / sizeof *a)]

static void body (const char **s, int depth) {
  char c = *(*s)++;
  if (depth > 8) return;
  switch (c) {
    case 's': case 'o': str (chance (50) ? PICK (names) : chance (50) ? PICK (paths) : "type='signal',arg0='x'"); break;
    case 'g': sig ("s"); break;
    case 'u': case 'i': case 'h': b32 (chance (70) ? below (8) : word ()); break;
    case 'y': b8 (below (256)); break;
    case 'v': { const char *t = PICK (sigs); if (!*t || t[1]) t = "s"; sig (t); const char *p = t; body (&p, depth + 1); break; }
    case 'a': {
      b32 (0); int len_at = at - 4; char e = **s; if (e == '{' || e == '(') pad (8);
      int start = at;
      const char *after = *s;
      for (int n = below (chance (95) ? 4 : 200); n; n--) { const char *p = *s; body (&p, depth + 1); after = p; }
      if (after == *s) { if (e == '{' || e == '(') { while (**s && **s != '}' && **s != ')') (*s)++; if (**s) after = *s + 1; } else after = *s + 1; }
      uint32_t len = chance (97) ? at - start : word (); memcpy (out + len_at, &len, 4); *s = after; break;
    }
    case '{': case '(': pad (8); while (**s && **s != '}' && **s != ')') body (s, depth + 1); if (**s) (*s)++; break;
  }
}
static int message (int fd, int hello) {
  static uint32_t serial;
  at = 0;
  b8 (chance (97) ? 'l' : 'B'); b8 (hello ? 1 : chance (80) ? 1 : below (7)); b8 (chance (80) ? 0 : below (256)); b8 (chance (97) ? 1 : 2);
  b32 (0); b32 (chance (97) ? ++serial : 0); b32 (0);
  int fields = at;
  const char *signature = hello ? "" : PICK (sigs);
  field (1, "o", hello ? paths[0] : PICK (paths));
  if (hello || chance (90)) field (2, "s", hello ? faces[0] : PICK (faces));
  field (3, "s", hello ? "Hello" : PICK (members));
  if (hello || chance (90)) field (6, "s", hello ? names[0] : PICK (names));
  if (*signature) field (8, "g", signature);
  if (chance (10) && !hello) { pad (8); b8 (below (12)); sig (PICK (sigs)); b32 (word ()); }
  uint32_t header = at - fields; memcpy (out + fields - 4, &header, 4);
  pad (8);
  int start = at; const char *p = signature; while (*p) body (&p, 0);
  uint32_t length = chance (97) || hello ? at - start : word (); memcpy (out + 4, &length, 4);
  if (!hello) for (int i = chance (10) ? 1 + below (4) : 0; i; i--) out[below (at)] ^= 1 << below (8);
  int files[1], count = 0;
  if (!hello && chance (5)) { files[0] = memfd_create ("bus", 0); count = files[0] >= 0; }
  int cut = chance (10) && !hello ? 1 + below (at) : at;
  int ok = put (fd, out, cut, files, count) >= 0 && (cut == at || put (fd, out + cut, at - cut, NULL, 0) >= 0);
  if (count) close (files[0]);
  return ok;
}
int main (int argc, char **argv) {
  uint32_t first = argc > 1 ? atoi (argv[1]) : 1, seeds = argc > 2 ? atoi (argv[2]) : 20;
  setvbuf (stdout, NULL, _IOLBF, 0);
  const char *address = getenv ("DBUS_SESSION_BUS_ADDRESS");
  int opened = 0, refused = 0, ended = 0; long messages = 0;
  static uint8_t back[1 << 16];
  for (uint32_t seed = first; seed < first + seeds; seed++) {
    reseed (seed);
    char path[108] = ""; if (address && !strncmp (address, "unix:path=", 10)) snprintf (path, sizeof path, "%.*s", (int) strcspn (address + 10, ",;"), address + 10);
    int fd = dial (*path ? path : runtime_path ("bus"));
    if (fd < 0) { refused++; usleep (20000); continue; }
    static const char auth[] = "\0AUTH EXTERNAL 31303030\r\nNEGOTIATE_UNIX_FD\r\nBEGIN\r\n";
    int dead = put (fd, auth, sizeof auth - 1, NULL, 0) < 0 || take (fd, back, sizeof back, 2000) <= 0;
    if (!dead) { opened++; dead = !message (fd, 1); }
    for (int i = 0; i < 300 && !dead; i++) {
      dead = !message (fd, 0); messages++;
      for (;;) { int n = take (fd, back, sizeof back, 0); if (n < 0) dead = 1; if (n <= 0) break; }
      if (chance (2)) usleep (1000);
    }
    ended += dead;
    close (fd);
  }
  printf ("flood bus: seeds %u, connections %d, ended by the bus %d, refused %d, messages %ld\n", seeds, opened, ended, refused, messages);
  return 0;
}
