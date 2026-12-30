// Sends a notification on each key press of its window-less loop: stdin is not needed, it sends one a second, five
// times, and prints what the server answers: the id, then NotificationClosed with its reason or ActionInvoked.
#include <gio/gio.h>
#include <stdio.h>
#include <stdlib.h>

static void heard (GDBusConnection *bus, const gchar *sender, const gchar *path, const gchar *iface, const gchar *signal,
                   GVariant *args, gpointer data) {
  gchar *said = g_variant_print(args, FALSE);
  printf("signal %s %s\n", signal, said);
  fflush(stdout);
  g_free(said);
}

static int left = 5;
static gboolean send_one (gpointer data) {
  GDBusConnection *bus = data;
  GError *error = NULL;
  const gchar *none[] = { NULL };
  GVariantBuilder hints;
  g_variant_builder_init(&hints, G_VARIANT_TYPE("a{sv}"));
  GVariant *answer = g_dbus_connection_call_sync(bus, "org.freedesktop.Notifications", "/org/freedesktop/Notifications",
    "org.freedesktop.Notifications", "Notify", g_variant_new("(susss^asa{sv}i)", "probe", 0u, "", "Probe title", "Probe body", none, &hints, -1),
    G_VARIANT_TYPE("(u)"), G_DBUS_CALL_FLAGS_NONE, 10000, NULL, &error);
  if (answer == NULL) printf("notify error %s\n", error->message);
  else { guint32 id; g_variant_get(answer, "(u)", &id); printf("notify id %u\n", id); g_variant_unref(answer); }
  g_clear_error(&error);
  fflush(stdout);
  return --left > 0 ? G_SOURCE_CONTINUE : G_SOURCE_REMOVE;
}

int main (void) {
  GError *error = NULL;
  GDBusConnection *bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, &error);
  if (bus == NULL) { printf("no bus: %s\n", error->message); return 1; }
  g_dbus_connection_signal_subscribe(bus, NULL, "org.freedesktop.Notifications", NULL, NULL, NULL, G_DBUS_SIGNAL_FLAGS_NONE, heard, NULL, NULL);
  printf("ready\n");
  fflush(stdout);
  g_timeout_add_seconds(4, send_one, bus);
  g_main_loop_run(g_main_loop_new(NULL, FALSE));
  return 0;
}
