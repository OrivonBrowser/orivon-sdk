/* Copy and paste between two connections, the clipboard and the primary selection, and the errors of the sources and
   offers. Prints "obs <claim> <what was seen>": the same lines on Linux and in a tab is the pass. */
#include "common.h"

static void on_key (Conn *c, uint32_t code) {}
static void on_button (Conn *c, uint32_t b, int down) {}
static void dd_enter (void *d, struct wl_data_device *dd, uint32_t s, struct wl_surface *su, wl_fixed_t x, wl_fixed_t y, struct wl_data_offer *o) {}
static void dd_leave (void *d, struct wl_data_device *dd) {}
static void dd_motion (void *d, struct wl_data_device *dd, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void dd_drop (void *d, struct wl_data_device *dd) {}
#define obs(id, ...) do { printf ("obs %s ", id); printf (__VA_ARGS__); putchar ('\n'); fflush (stdout); } while (0)

static uint32_t sum (const uint8_t *p, size_t n) { uint32_t h = 2166136261u; for (size_t i = 0; i < n; i++) h = (h ^ p[i]) * 16777619; return h; }
static const char *types_of (Offer *o) {
  static char line[1024]; line[0] = 0;
  if (!o) return "none";
  for (int i = 0; i < o->ntypes; i++) { strcat (line, o->types[i]); strcat (line, ";"); }
  return line;
}
static void read_all (const char *id, Conn *c, Offer *o, const char *type, int ms) {
  uint8_t *got; size_t len; int ended = take (c, o, type, &got, &len, ms);
  obs (id, "%s: ended=%d size=%zu sum=%08x", type, ended, len, len ? sum (got, len) : 0);
  free (got);
}

/* A connection of its own does one bad thing; what the display answers. */
static void error_of (const char *id, const char *what, void (*bad) (Conn *)) {
  Conn *e = connect_as ("E", 0); window (e, 0); wait_focus (e);
  bad (e); wl_display_flush (e->display);
  int r = wl_display_roundtrip (e->display); if (r >= 0) r = wl_display_roundtrip (e->display);
  const struct wl_interface *iface = NULL; uint32_t object = 0, code = 0;
  if (wl_display_get_error (e->display) == EPROTO) code = wl_display_get_protocol_error (e->display, &iface, &object);
  if (wl_display_get_error (e->display)) obs (id, "%s: error %s %u", what, iface ? iface->name : "?", code);
  else obs (id, "%s: no error", what);
  wl_display_disconnect (e->display); nconns--; settle (150);
}
static Payload one[1] = { { "text/plain;charset=utf-8", (const uint8_t *) "x", 1 } };
static void bad_mask (Conn *e) { Source *s = source (e, "s", one, 1); wl_data_source_set_actions (s->proxy, 8); }
static void bad_twice (Conn *e) { Source *s = source (e, "s", one, 1); wl_data_source_set_actions (s->proxy, 1); wl_data_source_set_actions (s->proxy, 2); }
static void bad_actions_selection (Conn *e) { Source *s = source (e, "s", one, 1); wl_data_source_set_actions (s->proxy, 1); wl_data_device_set_selection (e->device, s->proxy, e->serial); }
static void bad_selection_actions (Conn *e) { Source *s = source (e, "s", one, 1); wl_data_device_set_selection (e->device, s->proxy, e->serial); wl_data_source_set_actions (s->proxy, 1); }
static void same_source_twice (Conn *e) { Source *s = source (e, "s", one, 1); wl_data_device_set_selection (e->device, s->proxy, e->serial); wl_data_device_set_selection (e->device, s->proxy, e->serial); }
static void own_offer (Conn *e) {
  Source *s = source (e, "s", one, 1); wl_data_device_set_selection (e->device, s->proxy, e->serial);
  wl_display_roundtrip (e->display); wl_display_roundtrip (e->display);
}
static void bad_finish (Conn *e) { own_offer (e); if (e->selection) wl_data_offer_finish (e->selection->proxy); }
static void offer_actions_on_selection (Conn *e) { own_offer (e); if (e->selection) wl_data_offer_set_actions (e->selection->proxy, 1, 1); }
static void offer_bad_mask (Conn *e) { own_offer (e); if (e->selection) wl_data_offer_set_actions (e->selection->proxy, 16, 0); }
static void offer_accept_selection (Conn *e) { own_offer (e); if (e->selection) wl_data_offer_accept (e->selection->proxy, e->serial, "text/plain"); }

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); signal (SIGPIPE, SIG_IGN); verbose = argc > 1;
  Conn *a = connect_as ("A", 0); window (a, 1);
  obs ("wl_data_device_manager.create_data_source", "bound version %d, primary %d", a->device_version, a->pmanager != NULL);
  obs ("wl_data_device.selection", "A focused=%d", wait_focus (a));

  size_t big = 5 << 20;
  static const char emoji[] = "h\xc3\xa9 \xf0\x9f\x98\x80 \xe2\x9c\x93\r\nline two\n", bad[] = "a\xff\xfe\x80z";
  Payload set[] = {
    { "text/plain;charset=utf-8", (const uint8_t *) emoji, sizeof emoji - 1 }, { "text/html", (const uint8_t *) "<b>bold</b>", 11 },
    { "image/png", pattern (100000), 100000 }, { "application/x-probe-custom", pattern (big), big },
    { "text/uri-list", (const uint8_t *) "file:///tmp/a%20b\r\n", 19 }, { "x/empty", (const uint8_t *) "", 0 },
    { "x/one", (const uint8_t *) "1", 1 }, { "x/invalid-utf8", (const uint8_t *) bad, sizeof bad - 1 },
  };
  Source *s1 = source (a, "s1", set, 8);
  a->selections = 0; wl_data_device_set_selection (a->device, s1->proxy, a->serial); sync_all ();
  obs ("wl_data_device.set_selection", "A told %d times of its own: %s", a->selections, types_of (a->selection));

  Conn *b = connect_as ("B", 0); window (b, 1); wait_focus (b); sync_all ();
  obs ("wl_data_offer.offer", "B sees %s", types_of (b->selection));
  obs ("wl_data_device.data_offer", "B selection events %d", b->selections > 0);
  for (int i = 0; i < 8; i++) read_all ("wl_data_offer.receive", b, b->selection, set[i].type, 8000);
  read_all ("wl_data_offer.receive", b, b->selection, "x/not-offered", 3000);
  obs ("wl_data_source.send", "s1 asked %d times", s1->sent);
  if (b->selection) { wl_data_offer_accept (b->selection->proxy, b->serial, "text/html"); sync_all (); obs ("wl_data_offer.accept", "on a selection: source target %s", s1->target ? s1->target : "(never)"); }

  Offer *old = b->selection;
  Source *s2 = source (b, "s2", one, 1); wl_data_device_set_selection (b->device, s2->proxy, b->serial); sync_all ();
  obs ("wl_data_source.cancelled", "s1 cancelled %d times once replaced", s1->cancelled);
  read_all ("wl_data_offer.destroy", b, old, "text/html", 3000);
  wl_data_offer_destroy (old->proxy);
  obs ("wl_data_source.offer", "B now sees %s", types_of (b->selection));
  wl_data_source_offer (s2->proxy, "x/late"); sync_all ();
  obs ("wl_data_source.offer", "a type added after set_selection: %s", types_of (b->selection));
  wl_data_source_destroy (s2->proxy); sync_all ();
  obs ("wl_data_source.destroy", "selection after its source is destroyed: %s", types_of (b->selection));
  wl_data_source_destroy (s1->proxy);

  Source *s3 = source (b, "s3", one, 1); wl_data_device_set_selection (b->device, s3->proxy, b->serial); sync_all ();
  wl_data_device_set_selection (b->device, NULL, b->serial); sync_all ();
  obs ("wl_data_device.set_selection", "set to none: %s, the old cancelled %d", types_of (b->selection), s3->cancelled);

  Payload silent[] = { { "text/plain", (const uint8_t *) "never", 5, 1, 0 } };
  Source *s4 = source (b, "s4", silent, 1); wl_data_device_set_selection (b->device, s4->proxy, b->serial); sync_all ();
  read_all ("wl_data_offer.receive", b, b->selection, "text/plain", 1500);
  Payload slow[] = { { "x/slow", pattern (200000), 200000, 0, 3 } };
  Source *s5 = source (b, "s5", slow, 1); wl_data_device_set_selection (b->device, s5->proxy, b->serial); sync_all ();
  read_all ("wl_data_offer.receive", b, b->selection, "x/slow", 8000);

  destroy_window (b); sync_all (); a->selections = 0; wait_focus (a); sync_all ();
  obs ("wl_data_device.selection", "A told on getting focus back: %d, %s", a->selections > 0, types_of (a->selection));
  read_all ("wl_data_offer.receive", a, a->selection, "x/slow", 8000);

  /* The program that copied ends. */
  Conn *c = connect_as ("C", 0); window (c, 1); wait_focus (c);
  Source *s6 = source (c, "s6", one, 1); wl_data_device_set_selection (c->device, s6->proxy, c->serial); sync_all ();
  wl_display_disconnect (c->display); nconns--; settle (200); wait_focus (a); sync_all ();
  obs ("wl_data_device_manager.get_data_device", "after the copying program ended A sees %s", types_of (a->selection));

  Conn *v = connect_as ("V", 1); window (v, 1); wait_focus (v);
  Source *s7 = source (v, "s7", one, 1); wl_data_device_set_selection (v->device, s7->proxy, v->serial); sync_all ();
  obs ("wl_data_device_manager.create_data_source", "version 1: sees %s", types_of (v->selection));
  read_all ("wl_data_offer.receive", v, v->selection, "text/plain;charset=utf-8", 3000);
  wl_display_disconnect (v->display); nconns--; settle (200); wait_focus (a); sync_all ();

  wl_data_device_release (a->device); sync_all (); a->selections = 0;
  Source *s8 = source (a, "s8", one, 1); wl_data_device_set_selection (a->device = wl_data_device_manager_get_data_device (a->manager, a->seat), s8->proxy, a->serial);
  wl_data_device_add_listener (a->device, &device_listener, a); sync_all ();
  obs ("wl_data_device.release", "a new device after release: %s", types_of (a->selection));

  /* The primary selection. */
  if (a->pmanager) {
    Source *p1 = psource (a, "p1", set, 3); a->primaries = 0;
    zwp_primary_selection_device_v1_set_selection (a->pdevice, p1->proxy, a->serial); sync_all ();
    obs ("zwp_primary_selection_device_v1.set_selection", "A told %d: %s", a->primaries > 0, types_of (a->primary));
    Conn *d = connect_as ("D", 0); window (d, 1); wait_focus (d); sync_all ();
    obs ("zwp_primary_selection_offer_v1.offer", "D sees %s", types_of (d->primary));
    obs ("zwp_primary_selection_device_v1.data_offer", "D told %d", d->primaries > 0);
    for (int i = 0; i < 3; i++) read_all ("zwp_primary_selection_offer_v1.receive", d, d->primary, set[i].type, 8000);
    read_all ("zwp_primary_selection_offer_v1.receive", d, d->primary, "x/not-offered", 3000);
    Source *p2 = psource (d, "p2", one, 1); zwp_primary_selection_device_v1_set_selection (d->pdevice, p2->proxy, d->serial); sync_all ();
    obs ("zwp_primary_selection_source_v1.cancelled", "p1 cancelled %d", p1->cancelled);
    obs ("zwp_primary_selection_source_v1.send", "D reads its own: %s", types_of (d->primary));
    read_all ("zwp_primary_selection_source_v1.send", d, d->primary, "text/plain;charset=utf-8", 3000);
    zwp_primary_selection_source_v1_destroy (p2->proxy); sync_all ();
    obs ("zwp_primary_selection_source_v1.destroy", "after its source is destroyed: %s", types_of (d->primary));
    Source *p3 = psource (d, "p3", one, 1); zwp_primary_selection_device_v1_set_selection (d->pdevice, p3->proxy, d->serial); sync_all ();
    zwp_primary_selection_device_v1_set_selection (d->pdevice, NULL, d->serial); sync_all ();
    obs ("zwp_primary_selection_device_v1.selection", "set to none: %s, cancelled %d", types_of (d->primary), p3->cancelled);
    obs ("zwp_primary_selection_device_v1.set_selection", "the clipboard is apart: %s", types_of (d->selection));
    zwp_primary_selection_device_v1_destroy (d->pdevice); zwp_primary_selection_device_manager_v1_destroy (d->pmanager); sync_all ();
    obs ("zwp_primary_selection_device_manager_v1.destroy", "error %d", wl_display_get_error (d->display));
    wl_display_disconnect (d->display); nconns--; settle (200); wait_focus (a); sync_all ();
  }

  error_of ("wl_data_source.error.invalid_action_mask", "set_actions 8", bad_mask);
  error_of ("wl_data_source.set_actions", "set_actions twice", bad_twice);
  error_of ("wl_data_source.error.invalid_source", "a dnd source as selection", bad_actions_selection);
  error_of ("wl_data_source.error.invalid_source", "set_actions on a selection source", bad_selection_actions);
  error_of ("wl_data_device.set_selection", "the same source twice", same_source_twice);
  error_of ("wl_data_offer.error.invalid_finish", "finish a selection offer", bad_finish);
  error_of ("wl_data_offer.error.invalid_offer", "set_actions on a selection offer", offer_actions_on_selection);
  error_of ("wl_data_offer.error.invalid_action_mask", "set_actions 16", offer_bad_mask);
  error_of ("wl_data_offer.accept", "accept on a selection offer", offer_accept_selection);
  puts ("data done");
  return 0;
}
