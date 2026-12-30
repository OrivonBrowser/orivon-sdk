/* limit-bus: bus connections and match rules of one program. */
#include "limit.h"
#include <dbus/dbus.h>
static DBusConnection *join (void) {
  DBusError e; dbus_error_init (&e);
  DBusConnection *c = dbus_bus_get_private (DBUS_BUS_SESSION, &e);
  if (c) dbus_connection_set_exit_on_disconnect (c, FALSE);
  if (dbus_error_is_set (&e)) dbus_error_free (&e);
  return c;
}
static void leave (DBusConnection *c) { dbus_connection_close (c); dbus_connection_unref (c); }
static int connections (void) {
  DBusConnection *c[90]; int n = 0;
  while (n < 90 && (c[n] = join ())) n++;
  for (int i = 0; i < n; i++) leave (c[i]);
  return n;
}
static int rule (DBusConnection *c, int i, int add) {
  DBusError e; dbus_error_init (&e); char r[80]; snprintf (r, sizeof r, "type='signal',member='m%d'", i);
  if (add) dbus_bus_add_match (c, r, &e); else dbus_bus_remove_match (c, r, &e);
  if (dbus_error_is_set (&e)) { dbus_error_free (&e); return 0; }
  return 1;
}
static int rules (void) {
  DBusConnection *c[8]; int n = 0, i;
  for (int k = 0; k < 8; k++) { c[k] = join (); if (!c[k]) return -1; for (i = 0; i < 600 && rule (c[k], i, 1); i++) n++; }
  for (int k = 0; k < 8; k++) leave (c[k]);
  return n;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  int a = connections (), b = connections ();
  judge ("H005", "bus connections", a, b, 64, 64);
  a = rules (); b = rules ();
  judge ("H037", "match rules of a program", a, b, 2048, 2048);
  return 0;
}
