// What the probes share: checks, connections, and calls that are answered by another connection of the same process.
#define _GNU_SOURCE
#include <dbus/dbus.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static int failures;
static void check(const char *id, int ok, const char *seen) {
	if (ok) printf("ok %s\n", id); else { failures++; printf("not ok %s %s\n", id, seen ? seen : ""); }
	fflush(stdout);
}
#define BUS "org.freedesktop.DBus"
#define OBJ "/org/freedesktop/DBus"

static DBusConnection *open_bus(void) {
	DBusError e; dbus_error_init(&e);
	DBusConnection *c = dbus_bus_get_private(DBUS_BUS_SESSION, &e);
	if (!c) { printf("not ok connect %s\n", e.message); exit(1); }
	dbus_connection_set_exit_on_disconnect(c, FALSE);
	return c;
}
// A call to the bus or to anyone: the reply, or the error message. Never NULL but on a timeout.
static DBusMessage *call(DBusConnection *c, DBusMessage *m) {
	DBusPendingCall *p = NULL;
	if (!dbus_connection_send_with_reply(c, m, &p, 4000) || !p) return NULL;
	dbus_pending_call_block(p);
	DBusMessage *r = dbus_pending_call_steal_reply(p);
	dbus_pending_call_unref(p); dbus_message_unref(m);
	return r;
}
static DBusMessage *bus_call(DBusConnection *c, const char *method, int first, ...) {
	DBusMessage *m = dbus_message_new_method_call(BUS, OBJ, BUS, method);
	va_list a; va_start(a, first);
	if (first != DBUS_TYPE_INVALID) dbus_message_append_args_valist(m, first, a);
	va_end(a);
	return call(c, m);
}
static const char *err_of(DBusMessage *r) {
	if (!r) return "no reply";
	return dbus_message_get_type(r) == DBUS_MESSAGE_TYPE_ERROR ? dbus_message_get_error_name(r) : "";
}
static int is_error(DBusMessage *r, const char *name) {
	char full[200]; snprintf(full, sizeof full, "org.freedesktop.DBus.Error.%s", name);
	return strcmp(err_of(r), full) == 0;
}
static const char *str_of(DBusMessage *r) {
	const char *s = "";
	if (r && dbus_message_get_type(r) == DBUS_MESSAGE_TYPE_METHOD_RETURN) dbus_message_get_args(r, NULL, DBUS_TYPE_STRING, &s, DBUS_TYPE_INVALID);
	return s;
}
static long u_of(DBusMessage *r) {
	dbus_uint32_t u = 0;
	if (!r || dbus_message_get_type(r) != DBUS_MESSAGE_TYPE_METHOD_RETURN) return -1;
	DBusMessageIter i; dbus_message_iter_init(r, &i);
	if (dbus_message_iter_get_arg_type(&i) == DBUS_TYPE_BOOLEAN) { dbus_bool_t b; dbus_message_iter_get_basic(&i, &b); return b; }
	dbus_message_iter_get_basic(&i, &u);
	return u;
}
// The next signal or call that arrives at `c` and passes `want`, within ms.
static DBusMessage *next_of(DBusConnection *c, const char *member, int ms) {
	for (int t = 0; t <= ms; t += 20) {
		DBusMessage *m;
		dbus_connection_read_write(c, 20);
		while ((m = dbus_connection_pop_message(c))) {
			if (!member || (dbus_message_get_member(m) && !strcmp(dbus_message_get_member(m), member))) return m;
			dbus_message_unref(m);
		}
	}
	return NULL;
}
static void drain(DBusConnection *c) { DBusMessage *m; while ((m = next_of(c, NULL, 100))) dbus_message_unref(m); }
