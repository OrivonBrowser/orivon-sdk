/* mute: a window whose program stops listening after its first picture, and a bus name that answers no call. The page must
   not wait for it: the windows beside it go on, and a caller of the name is told by its own time limit. */
#include "window.h"
#include <dbus/dbus.h>
#include <pthread.h>
#include <time.h>
static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x7a2020); }
static double now (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static DBusConnection *join (void) {
  DBusError e; dbus_error_init (&e);
  DBusConnection *c = dbus_bus_get_private (DBUS_BUS_SESSION, &e);
  if (!c) { printf ("mute: no bus: %s\n", e.message); exit (1); }
  dbus_connection_set_exit_on_disconnect (c, FALSE);
  return c;
}
static void *call (void *d) {
  DBusError e; dbus_error_init (&e);
  DBusConnection *silent = join (), *caller = join ();
  dbus_bus_request_name (silent, "org.probe.Silent", 0, &e);
  DBusMessage *m = dbus_message_new_method_call ("org.probe.Silent", "/", "org.probe.Silent", "Never");
  double t = now ();
  DBusMessage *r = dbus_connection_send_with_reply_and_block (caller, m, 4000, &e); t = now () - t;
  printf ("%s H035 a call nobody answers ends by the caller's limit (%s after %.1f s)\n", !r && t > 3.5 && t < 8 && dbus_error_has_name (&e, DBUS_ERROR_NO_REPLY) ? "ok" : "not ok", r ? "answered" : e.name, t);
  return NULL;
}
int main (void) {
  dbus_threads_init_default ();
  open_window ("mute");
  xdg_toplevel_unset_maximized (toplevel); wl_surface_commit (surface);
  /* A frame callback is asked for and never read. */
  while (!configured) wl_display_dispatch (display);
  wl_callback_destroy (wl_surface_frame (surface)); redraw (); wl_display_flush (display);
  pthread_t t; pthread_create (&t, NULL, call, NULL); pthread_join (t, NULL);
  printf ("mute: silent from here on\n");
  for (;;) sleep (100);
}
