// Names Linux programs look for and that are not there, on both buses: each has to answer at once, so that no program
// hangs on one. More than half a second is a fail.
#include "common.h"
#include <time.h>
static long ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000L + t.tv_nsec / 1000000; }
int main(void) {
	DBusConnection *c = open_bus();
	const char *names[][3] = {
		{ "org.a11y.Bus", "/org/a11y/bus", "GetAddress" }, { "org.freedesktop.secrets", "/org/freedesktop/secrets", "OpenSession" },
		{ "org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver", "Inhibit" }, { "org.gnome.SessionManager", "/org/gnome/SessionManager", "Inhibit" },
		{ "org.freedesktop.FileManager1", "/org/freedesktop/FileManager1", "ShowItems" }, { "org.gtk.vfs.Daemon", "/org/gtk/vfs/Daemon", "GetConnection" },
		{ "ca.desrt.dconf", "/ca/desrt/dconf/Writer/user", "Change" }, { "org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher", "RegisterStatusNotifierItem" },
		{ "org.freedesktop.PowerManagement.Inhibit", "/org/freedesktop/PowerManagement/Inhibit", "Inhibit" }, { "org.mpris.MediaPlayer2.other", "/org/mpris/MediaPlayer2", "Play" },
	};
	for (int k = 0; k < 10; k++) {
		long from = ms();
		DBusMessage *r = call(c, dbus_message_new_method_call(names[k][0], names[k][1], names[k][0], names[k][2]));
		long took = ms() - from;
		char id[96], seen[200]; snprintf(id, sizeof id, "names.%s", names[k][0]); snprintf(seen, sizeof seen, "%s after %ld ms", err_of(r), took);
		check(id, is_error(r, "ServiceUnknown") && took < 500, seen);
	}
	long from = ms();
	DBusError e; dbus_error_init(&e);
	DBusConnection *s = dbus_bus_get_private(DBUS_BUS_SYSTEM, &e);
	long took = ms() - from;
	char seen[300]; snprintf(seen, sizeof seen, "%s after %ld ms", s ? "connected" : e.message, took);
	check("names.system-bus-refused-at-once", !s && took < 500, seen);
	printf("done %d failed\n", failures);
	return 0;
}
