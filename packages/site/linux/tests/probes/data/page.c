/* The page's clipboard and a program's: Ctrl+1..7 copies a sample, Ctrl+V prints what the selection holds. The script
   reads the browser's clipboard after a copy, and writes it before a paste. */
#include "common.h"

static void on_button (Conn *c, uint32_t b, int down) {}
static void dd_enter (void *d, struct wl_data_device *dd, uint32_t s, struct wl_surface *su, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {}
static void dd_leave (void *d, struct wl_data_device *dd) {}
static void dd_motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void dd_drop (void *d, struct wl_data_device *dd) {}
static uint32_t sum (const uint8_t *p, size_t n) { uint32_t h = 2166136261u; for (size_t i = 0; i < n; i++) h = (h ^ p[i]) * 16777619; return h; }

static Payload samples[7][3];
/* 4 by 4, some of it half transparent. */
static const uint8_t picture[] = { 137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,4,0,0,0,4,8,6,0,0,0,169,241,158,126,0,0,0,47,73,68,65,84,120,156,21,200,49,1,0,48,12,195,176,0,11,156,129,240,89,80,229,183,121,135,30,37,153,91,145,57,171,164,134,168,209,31,24,2,131,31,107,136,53,244,0,175,173,30,89,92,93,45,60,0,0,0,0,73,69,78,68,174,66,96,130 };
static void on_key (Conn *c, uint32_t code) {
  if (code >= 2 && code <= 8) {
    int k = code - 2, n = k == 3 || k == 5 ? 2 : 1;
    Source *s = source (c, "s", samples[k], n);
    wl_data_device_set_selection (c->device, s->proxy, c->serial); wl_display_flush (c->display);
    say ("copied %d", k + 1);
  }
  if (code == 47) {
    Offer *o = c->selection;
    if (!o) { say ("obs paste nothing"); return; }
    const char *type = NULL; char line[1024] = "";
    for (int i = 0; i < o->ntypes; i++) { strcat (line, o->types[i]); strcat (line, " "); if (!strcmp (o->types[i], "text/plain;charset=utf-8")) type = o->types[i]; }
    say ("obs types %s", line);
    if (!type) return;
    uint8_t *got; size_t len; int ended = take (c, o, type, &got, &len, 5000);
    if (len < 80) say ("obs paste ended=%d [%.*s]", ended, (int) len, got ? (char *) got : "");
    else say ("obs paste ended=%d size=%zu sum=%08x", ended, len, sum (got, len));
  }
}

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0); signal (SIGPIPE, SIG_IGN); verbose = 0;
  static const char one[] = "h\xc3\xa9llo \xf0\x9f\x98\x80 world", two[] = "a\r\nb\nc", bad[] = "x\xff\xfey";
  size_t big = 5 << 20; uint8_t *b = malloc (big); memset (b, 'z', big);
  samples[0][0] = (Payload) { "text/plain;charset=utf-8", (const uint8_t *) one, sizeof one - 1 };
  samples[1][0] = (Payload) { "text/plain;charset=utf-8", (const uint8_t *) two, sizeof two - 1 };
  samples[2][0] = (Payload) { "text/plain;charset=utf-8", b, big };
  samples[3][0] = (Payload) { "text/uri-list", (const uint8_t *) "file:///tmp/x\r\n", 15 };
  samples[3][1] = (Payload) { "application/x-probe", (const uint8_t *) "abc", 3 };
  samples[4][0] = (Payload) { "text/plain;charset=utf-8", (const uint8_t *) bad, sizeof bad - 1 };
  samples[5][0] = (Payload) { "text/plain;charset=utf-8", (const uint8_t *) "bold", 4 };
  samples[5][1] = (Payload) { "text/html", (const uint8_t *) "<b>bold</b>", 11 };
  samples[6][0] = (Payload) { "image/png", picture, sizeof picture };
  Conn *a = connect_as ("A", 0); window (a, 1); wait_focus (a);
  say ("page ready");
  for (;;) if (pump (1000, NULL, NULL, -1, NULL, NULL) == 0 && wl_display_get_error (a->display)) return 1;
}
