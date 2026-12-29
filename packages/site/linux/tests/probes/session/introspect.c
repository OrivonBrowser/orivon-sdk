// Prints what the bus says of the objects it serves, for compare.py to hold against the published interfaces.
#include "common.h"
int main(void) {
	DBusConnection *a = open_bus();
	const char *paths[][2] = { { "org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop" }, { "org.freedesktop.Notifications", "/org/freedesktop/Notifications" } };
	for (int i = 0; i < 2; i++) {
		DBusMessage *r = call(a, dbus_message_new_method_call(paths[i][0], paths[i][1], "org.freedesktop.DBus.Introspectable", "Introspect"));
		printf("%s", str_of(r));
	}
	return 0;
}
