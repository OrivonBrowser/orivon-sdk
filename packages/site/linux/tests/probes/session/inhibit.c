// Idle is inhibited through the portal, held for `argv[1]` seconds and let go, then the program stays a while.
#include <gio/gio.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

int main(int argc, char **argv) {
	setvbuf(stdout, NULL, _IOLBF, 0);
	g_autoptr(GDBusConnection) bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, NULL);
	g_autoptr(GError) error = NULL;
	g_autoptr(GVariant) r = g_dbus_connection_call_sync(bus, "org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop",
		"org.freedesktop.portal.Inhibit", "Inhibit", g_variant_new("(su@a{sv})", "", 8, g_variant_new_array(G_VARIANT_TYPE("{sv}"), NULL, 0)),
		G_VARIANT_TYPE("(o)"), 0, -1, NULL, &error);
	if (!r) { printf("not ok inhibit.taken %s\n", error->message); return 1; }
	const char *handle;
	g_variant_get(r, "(&o)", &handle);
	printf("ok inhibit.taken %s\n", handle);
	sleep(argc > 1 ? atoi(argv[1]) : 10);
	g_autoptr(GVariant) c = g_dbus_connection_call_sync(bus, "org.freedesktop.portal.Desktop", handle, "org.freedesktop.portal.Request", "Close", NULL, NULL, 0, -1, NULL, &error);
	printf("%s inhibit.closed %s\n", c ? "ok" : "not ok", c ? "" : error->message);
	sleep(8);
	printf("done\n");
	return 0;
}
