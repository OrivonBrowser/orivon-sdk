/* Sound, a picture and a file dialog at once: a thread plays a tone, the window draws a bar that moves with each frame, and "o"
   asks the desktop portal for a file while both go on. It prints what was chosen; "q" ends. */
#include "window.h"
#include <dbus/dbus.h>
#include <errno.h>
#include <poll.h>
#include <pulse/error.h>
#include <pulse/simple.h>
#include <math.h>
#include <pthread.h>

static int bar; static volatile int playing = 1; static long played;
static DBusConnection *bus;

static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x202830); rect (p, w, h, bar % w, h / 2 - 30, 60, 60, 0x88c0d0); }

static void *tone (void *unused) {
  static short samples[2048];
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 44100, 2 };
  int error; pa_simple *s = pa_simple_new (NULL, "all", PA_STREAM_PLAYBACK, NULL, "tone", &spec, NULL, NULL, &error);
  if (!s) { printf ("sound: %s\n", pa_strerror (error)); return NULL; }
  for (long at = 0; playing; at += 1024) {
    for (int i = 0; i < 1024; i++) samples[2 * i] = samples[2 * i + 1] = (short) (3000 * sin (2 * 3.14159265 * 440 * (at + i) / 44100));
    if (pa_simple_write (s, samples, sizeof samples, &error) < 0) { printf ("sound: %s\n", pa_strerror (error)); break; }
    played += 1024;
    if (at == 44 * 1024) printf ("sound: playing\n");
  }
  pa_simple_free (s);
  return NULL;
}

static void frame_done (void *data, struct wl_callback *callback, uint32_t time);
static const struct wl_callback_listener frame_listener = { frame_done };
static void animate (void) { wl_callback_add_listener (wl_surface_frame (surface), &frame_listener, NULL); redraw (); }
static void frame_done (void *data, struct wl_callback *callback, uint32_t time) { wl_callback_destroy (callback); bar += 4; animate (); }

static void ask_file (void) {
  DBusError e; dbus_error_init (&e);
  DBusMessage *m = dbus_message_new_method_call ("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.FileChooser", "OpenFile");
  const char *parent = "", *title = "Choose a file"; DBusMessageIter it, options;
  dbus_message_iter_init_append (m, &it);
  dbus_message_iter_append_basic (&it, DBUS_TYPE_STRING, &parent);
  dbus_message_iter_append_basic (&it, DBUS_TYPE_STRING, &title);
  dbus_message_iter_open_container (&it, DBUS_TYPE_ARRAY, "{sv}", &options);
  dbus_message_iter_close_container (&it, &options);
  DBusMessage *reply = dbus_connection_send_with_reply_and_block (bus, m, 10000, &e);
  if (!reply) { printf ("dialog: %s\n", e.message); return; }
  printf ("dialog: asked\n");
}
static void heard (DBusMessage *m) {
  if (!dbus_message_is_signal (m, "org.freedesktop.portal.Request", "Response")) return;
  DBusMessageIter it, results, entry, value, uris; uint32_t code = 9;
  dbus_message_iter_init (m, &it); dbus_message_iter_get_basic (&it, &code); dbus_message_iter_next (&it);
  printf ("dialog: answer %u\n", code);
  for (dbus_message_iter_recurse (&it, &results); dbus_message_iter_get_arg_type (&results) == DBUS_TYPE_DICT_ENTRY; dbus_message_iter_next (&results)) {
    const char *key, *uri;
    dbus_message_iter_recurse (&results, &entry); dbus_message_iter_get_basic (&entry, &key);
    if (strcmp (key, "uris")) continue;
    dbus_message_iter_next (&entry); dbus_message_iter_recurse (&entry, &value); dbus_message_iter_recurse (&value, &uris);
    if (dbus_message_iter_get_arg_type (&uris) != DBUS_TYPE_STRING) continue;
    dbus_message_iter_get_basic (&uris, &uri);
    char text[64] = ""; FILE *f = fopen (uri + strlen ("file://"), "r");
    if (!f) { printf ("dialog: cannot open %s: %s\n", uri, strerror (errno)); continue; }
    size_t n = fread (text, 1, sizeof text - 1, f); fclose (f);
    printf ("dialog: read %.*s from %s (sound %ld frames, bar %d)\n", (int) n, text, uri, played, bar);
  }
}

static void keymap (void *d, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) { close (fd); }
static void kenter (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s, struct wl_array *keys) {}
static void kleave (void *d, struct wl_keyboard *k, uint32_t serial, struct wl_surface *s) {}
static void key (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t time, uint32_t code, uint32_t state) {
  if (!state) return;
  if (code == 24) ask_file (); else if (code == 16) running = 0;
}
static void modifiers (void *d, struct wl_keyboard *k, uint32_t serial, uint32_t a, uint32_t b, uint32_t c, uint32_t group) {}
static void repeat (void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap, kenter, kleave, key, modifiers, repeat };

int main (void) {
  dbus_threads_init_default ();
  DBusError e; dbus_error_init (&e);
  open_window ("all");
  wl_display_roundtrip (display);
  bus = dbus_bus_get (DBUS_BUS_SESSION, &e);
  if (!bus) { fprintf (stderr, "no session bus: %s\n", e.message); return 1; }
  dbus_bus_add_match (bus, "type='signal',interface='org.freedesktop.portal.Request'", NULL);
  wl_keyboard_add_listener (wl_seat_get_keyboard (seat), &keyboard_listener, NULL);
  pthread_t thread; pthread_create (&thread, NULL, tone, NULL);
  animate ();
  int fd; dbus_connection_get_unix_fd (bus, &fd);
  while (running) {
    struct pollfd at[2] = { { wl_display_get_fd (display), POLLIN, 0 }, { fd, POLLIN, 0 } };
    wl_display_dispatch_pending (display); wl_display_flush (display);
    DBusMessage *m;
    while (dbus_connection_read_write (bus, 0), (m = dbus_connection_pop_message (bus))) { heard (m); dbus_message_unref (m); }
    if (poll (at, 2, -1) < 0) break;
    if (at[0].revents && wl_display_dispatch (display) < 0) break;
  }
  playing = 0; pthread_join (thread, NULL);
  return 0;
}
