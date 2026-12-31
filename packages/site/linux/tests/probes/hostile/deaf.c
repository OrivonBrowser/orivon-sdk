/* deaf: a bus client that asked for signals and never reads, beside one that sends 16 MiB of them and one that only calls.
   The caller must be answered all along; what became of the deaf one is said, as is what it finds when it reads at last. */
#include <dbus/dbus.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
static double now (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static DBusConnection *join (void) {
  DBusError e; dbus_error_init (&e);
  DBusConnection *c = dbus_bus_get_private (DBUS_BUS_SESSION, &e);
  if (!c) { printf ("deaf: no bus: %s\n", e.message); exit (1); }
  dbus_connection_set_exit_on_disconnect (c, FALSE);
  return c;
}
static int ask (DBusConnection *c, double *slowest) {
  DBusError e; dbus_error_init (&e); double t = now ();
  int ok = dbus_bus_name_has_owner (c, "org.freedesktop.DBus", &e); t = now () - t;
  if (t > *slowest) *slowest = t;
  if (dbus_error_is_set (&e)) { dbus_error_free (&e); return 0; }
  return ok;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  DBusConnection *deaf = join (), *loud = join (), *plain = join ();
  DBusError e; dbus_error_init (&e);
  dbus_bus_add_match (deaf, "type='signal',interface='org.probe.Loud'", &e);
  char *text = malloc (65537); memset (text, 'x', 65536); text[65536] = 0;
  double slowest = 0; int answered = 0, sent = 0;
  for (int i = 0; i < 256; i++) {
    DBusMessage *m = dbus_message_new_signal ("/a", "org.probe.Loud", "Much");
    dbus_message_append_args (m, DBUS_TYPE_STRING, &text, DBUS_TYPE_INVALID);
    if (dbus_connection_send (loud, m, NULL)) { dbus_connection_flush (loud); sent++; }
    dbus_message_unref (m);
    if (i % 16 == 15) answered += ask (plain, &slowest);
  }
  printf ("%s H048 a third client is answered while one does not read (%d of 16, slowest %.2f s)\n", answered == 16 ? "ok" : "not ok", answered, slowest);
  double mine = 0; printf ("%s H048 the sender goes on after %d signals\n", ask (loud, &mine) ? "ok" : "not ok", sent);
  /* The deaf one reads at last: until nothing comes for 3 s, or its connection ends. */
  long got = 0; double last = now ();
  while (dbus_connection_get_is_connected (deaf) && now () - last < 3) {
    dbus_connection_read_write (deaf, 100);
    DBusMessage *m;
    while ((m = dbus_connection_pop_message (deaf))) { if (dbus_message_is_signal (m, "org.probe.Loud", "Much")) got++; last = now (); dbus_message_unref (m); }
  }
  printf ("deaf: read %ld of %d signals, %s\n", got, sent, dbus_connection_get_is_connected (deaf) ? "still connected" : "its connection was closed");
  DBusConnection *again = join (); double t = 0;
  printf ("%s H048 the same program may join the bus again\n", ask (again, &t) ? "ok" : "not ok");
  return 0;
}
