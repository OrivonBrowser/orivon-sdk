/* What is dropped from the computer onto a window: the types offered, every address, what each file holds, and saving
   over it in the way its name asks: ".trunc" truncates and writes, ".tmp" writes beside and renames over, ".map"
   changes it through mmap, ".append" adds to it. Keys: r reads every dropped path again, s saves them all again,
   w keeps the list of them in ./recent, as a program's list of recent files, which the next start reads and looks at. */
#include "common.h"
#include <dirent.h>
#include <sys/stat.h>

static char *paths[128]; static int npaths, drops;
static void on_button (Conn *c, uint32_t b, int down) {}
static uint32_t sum (const uint8_t *p, size_t n) { uint32_t h = 2166136261u; for (size_t i = 0; i < n; i++) h = (h ^ p[i]) * 16777619; return h; }

static void look (const char *when, const char *path) {
  struct stat st;
  DIR *d = opendir (path);
  if (d) { int n = 0; while (readdir (d)) n++; closedir (d); say ("obs %s %s: folder %d", when, path, n); return; }
  int fd = open (path, O_RDONLY);
  if (fd < 0 || fstat (fd, &st)) { say ("obs %s %s: %s", when, path, strerror (errno)); if (fd >= 0) close (fd); return; }
  uint8_t *all = malloc (st.st_size ? st.st_size : 1); size_t at = 0; ssize_t got;
  while (at < (size_t) st.st_size && (got = read (fd, all + at, st.st_size - at)) > 0) at += got;
  say ("obs %s %s: size=%lld read=%zu sum=%08x", when, path, (long long) st.st_size, at, sum (all, at));
  free (all); close (fd);
}
static int put (int fd, const char *text) { size_t n = strlen (text); return write (fd, text, n) == (ssize_t) n; }
static void save (const char *path) {
  int ok = 0; const char *how = "";
  if (strstr (path, ".trunc")) { how = "trunc"; int fd = open (path, O_WRONLY | O_TRUNC); ok = fd >= 0 && put (fd, "saved by truncating\n") && !close (fd); }
  else if (strstr (path, ".tmp")) {
    how = "tmp"; char beside[2048]; snprintf (beside, sizeof beside, "%s~", path);
    int fd = open (beside, O_WRONLY | O_CREAT | O_EXCL, 0600);
    ok = fd >= 0 && put (fd, "saved by renaming\n") && !fsync (fd) && !close (fd) && !rename (beside, path);
  } else if (strstr (path, ".map")) {
    how = "map"; int fd = open (path, O_RDWR); struct stat st;
    if (fd >= 0 && !fstat (fd, &st) && st.st_size >= 6) {
      char *m = mmap (NULL, st.st_size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
      if (m != MAP_FAILED) { memcpy (m, "MAPPED", 6); ok = !msync (m, st.st_size, MS_SYNC) && !munmap (m, st.st_size); }
      ok = !close (fd) && ok;
    }
  } else if (strstr (path, ".append")) { how = "append"; int fd = open (path, O_WRONLY | O_APPEND); ok = fd >= 0 && put (fd, "appended\n") && !close (fd); }
  else return;
  say ("obs save %s %s: %s", how, path, ok ? "ok" : strerror (errno));
  look ("after", path);
}
static int hex (char c) { return c <= '9' ? c - '0' : (c | 32) - 'a' + 10; }
static void on_key (Conn *c, uint32_t code) {
  if (code == 19) for (int i = 0; i < npaths; i++) look ("again", paths[i]);
  if (code == 31) for (int i = 0; i < npaths; i++) save (paths[i]);
  if (code == 17) { FILE *f = fopen ("recent", "w"); for (int i = 0; f && i < npaths; i++) fprintf (f, "%s\n", paths[i]); say ("obs recent %s", f && !fclose (f) ? "kept" : strerror (errno)); }
  if (code == 19 || code == 31 || code == 17) say ("key done %d", code);
}

static Offer *offer;
static void dd_enter (void *d, struct wl_data_device *dd, uint32_t serial, struct wl_surface *s, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {
  offer = of (o); if (!offer) return;
  static int told; if (told != drops + 1) { told = drops + 1; char line[1024] = ""; for (int i = 0; i < offer->ntypes; i++) { strcat (line, offer->types[i]); strcat (line, " "); } say ("obs types %s", line); }
  wl_data_offer_accept (offer->proxy, serial, "text/uri-list");
  wl_data_offer_set_actions (offer->proxy, 1, 1);
}
static void dd_leave (void *d, struct wl_data_device *dd) {}
static void dd_motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void dd_drop (void *d, struct wl_data_device *dd) {
  Conn *c = d; Offer *o = offer; if (!o) return;
  uint8_t *got; size_t len; int uris = 0;
  for (int i = 0; i < o->ntypes; i++) if (!strcmp (o->types[i], "text/uri-list")) uris = 1;
  int ended = take (c, o, uris ? "text/uri-list" : "text/plain;charset=utf-8", &got, &len, 8000);
  wl_data_offer_finish (o->proxy); wl_data_offer_destroy (o->proxy); wl_display_flush (c->display);
  drops++;
  if (!uris) { say ("obs text ended=%d '%.*s'", ended, (int) len, (char *) got); say ("dropped %d", drops); return; }
  char *text = strndup (got ? (char *) got : "", len), *save_at = NULL; int n = 0;
  for (char *uri = strtok_r (text, "\r\n", &save_at); uri; uri = strtok_r (NULL, "\r\n", &save_at), n++) {
    say ("obs uri %s", uri);
    if (strncmp (uri, "file://", 7)) continue;
    char *path = malloc (strlen (uri)), *out = path;
    for (char *p = uri + 7; *p; p++) if (*p == '%' && p[1] && p[2]) { *out++ = hex (p[1]) * 16 + hex (p[2]); p += 2; } else *out++ = *p;
    *out = 0;
    look ("open", path);
    if (npaths < 128) paths[npaths++] = path;
    save (path);
  }
  say ("dropped %d files %d", drops, n);
}

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0); signal (SIGPIPE, SIG_IGN); verbose = 0;
  Conn *a = connect_as ("A", 0); window (a, 1); wait_focus (a);
  FILE *recent = fopen ("recent", "r"); char line[2048];
  while (recent && fgets (line, sizeof line, recent)) { line[strcspn (line, "\n")] = 0; look ("recent", line); }
  say ("drop ready");
  for (;;) if (pump (1000, NULL, NULL, -1, NULL, NULL) == 0 && wl_display_get_error (a->display)) return 1;
}
