// A notification the person clicks: the sender is told the default action was taken. As libnotify speaks to the bus.
#include "common.h"
int main(void) {
	DBusConnection *c = open_bus();
	dbus_bus_add_match(c, "type='signal',interface='org.freedesktop.Notifications'", NULL);
	const char *app = "probe", *icon = "", *title = "Click me", *body = "please";
	const char *actions[] = { "default", "Open", "other", "Other" }, **a = actions;
	dbus_uint32_t replaces = 0; dbus_int32_t expire = -1;
	DBusMessage *m = dbus_message_new_method_call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify");
	DBusMessageIter i, list, hints;
	dbus_message_iter_init_append(m, &i);
	dbus_message_iter_append_basic(&i, DBUS_TYPE_STRING, &app);
	dbus_message_iter_append_basic(&i, DBUS_TYPE_UINT32, &replaces);
	dbus_message_iter_append_basic(&i, DBUS_TYPE_STRING, &icon);
	dbus_message_iter_append_basic(&i, DBUS_TYPE_STRING, &title);
	dbus_message_iter_append_basic(&i, DBUS_TYPE_STRING, &body);
	dbus_message_iter_open_container(&i, DBUS_TYPE_ARRAY, "s", &list);
	for (int k = 0; k < 4; k++) dbus_message_iter_append_basic(&list, DBUS_TYPE_STRING, a + k);
	dbus_message_iter_close_container(&i, &list);
	dbus_message_iter_open_container(&i, DBUS_TYPE_ARRAY, "{sv}", &hints);
	dbus_message_iter_close_container(&i, &hints);
	dbus_message_iter_append_basic(&i, DBUS_TYPE_INT32, &expire);
	DBusMessage *r = call(c, m);
	long id = r && !*err_of(r) ? u_of(r) : -1;
	check("click.notify", id > 0, err_of(r));
	DBusMessage *got = next_of(c, "ActionInvoked", 20000);
	const char *key = ""; dbus_uint32_t which = 0;
	if (got) dbus_message_get_args(got, NULL, DBUS_TYPE_UINT32, &which, DBUS_TYPE_STRING, &key, DBUS_TYPE_INVALID);
	check("click.ActionInvoked-default", got && which == id && !strcmp(key, "default"), got ? key : "nothing came");
	got = next_of(c, "NotificationClosed", 8000);
	dbus_uint32_t reason = 0;
	if (got) dbus_message_get_args(got, NULL, DBUS_TYPE_UINT32, &which, DBUS_TYPE_UINT32, &reason, DBUS_TYPE_INVALID);
	char seen[32]; snprintf(seen, sizeof seen, "reason %u", reason);
	check("click.NotificationClosed-dismissed", got && reason == 2, got ? seen : "nothing came");
	printf("done %d failed\n", failures);
	return 0;
}
