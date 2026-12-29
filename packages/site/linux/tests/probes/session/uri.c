// Addresses that may be opened, asked for without a click: the page asks, and the person's answer is the response.
#include "common.h"
#define PATH "/org/freedesktop/portal/desktop"
static DBusConnection *c;
static long open_it(const char *uri) {
	DBusMessage *m = dbus_message_new_method_call("org.freedesktop.portal.Desktop", PATH, "org.freedesktop.portal.OpenURI", "OpenURI");
	const char *parent = "";
	DBusMessageIter it, d; dbus_message_iter_init_append(m, &it);
	dbus_message_iter_append_basic(&it, 's', &parent); dbus_message_iter_append_basic(&it, 's', &uri);
	dbus_message_iter_open_container(&it, 'a', "{sv}", &d); dbus_message_iter_close_container(&it, &d);
	DBusMessage *r = call(c, m), *s;
	const char *p = "";
	if (!r || !dbus_message_get_args(r, NULL, 'o', &p, DBUS_TYPE_INVALID)) return -2;
	printf("asking %s\n", uri); fflush(stdout);
	while ((s = next_of(c, "Response", 90000))) if (!strcmp(dbus_message_get_path(s), p)) { dbus_uint32_t u; DBusMessageIter i; dbus_message_iter_init(s, &i); dbus_message_iter_get_basic(&i, &u); return u; }
	return -1;
}
int main(void) {
	c = open_bus();
	DBusError e; dbus_error_init(&e);
	dbus_bus_add_match(c, "type='signal',sender='org.freedesktop.portal.Desktop'", &e);
	char seen[32];
	long got = open_it("http://127.0.0.1:9/yes"); snprintf(seen, sizeof seen, "response %ld", got);
	check("portal.OpenURI.asked.yes", got == 0, seen);
	got = open_it("mailto:nobody@example.org"); snprintf(seen, sizeof seen, "response %ld", got);
	check("portal.OpenURI.asked.cancel", got == 1, seen);
	printf("done %d failed\n", failures);
	return 0;
}
