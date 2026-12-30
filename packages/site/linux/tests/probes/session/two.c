// Two processes: one owns a name and answers, then ends in the middle of a call, or is killed while it owns the name.
#include "common.h"
#include <signal.h>
#include <sys/wait.h>
static void serve(int die_on_second) {
	DBusConnection *c = open_bus();
	dbus_uint32_t f = 0; const char *name = "org.probe.Server";
	bus_call(c, "RequestName", DBUS_TYPE_STRING, &name, DBUS_TYPE_UINT32, &f, DBUS_TYPE_INVALID);
	for (int calls = 0;;) {
		if (!dbus_connection_read_write(c, 100)) exit(0);
		DBusMessage *m;
		while ((m = dbus_connection_pop_message(c))) {
			if (dbus_message_get_type(m) != DBUS_MESSAGE_TYPE_METHOD_CALL) continue;
			if (++calls == 2 && die_on_second) exit(0);
			DBusMessage *r = dbus_message_new_method_return(m);
			int pid = getpid(); dbus_message_append_args(r, DBUS_TYPE_INT32, &pid, DBUS_TYPE_INVALID);
			dbus_connection_send(c, r, NULL); dbus_connection_flush(c);
		}
	}
}
static DBusMessage *ask(DBusConnection *c) { return call(c, dbus_message_new_method_call("org.probe.Server", "/o", "org.probe.I", "Who")); }
static pid_t start(int die) { pid_t p = fork(); if (p == 0) serve(die); return p; }
static int owned(DBusConnection *c, int want) {
	const char *name = "org.probe.Server";
	for (int k = 0; k < 200; k++) { if (u_of(bus_call(c, "NameHasOwner", DBUS_TYPE_STRING, &name, DBUS_TYPE_INVALID)) == want) return 1; usleep(25000); }
	return 0;
}
int main(void) {
	pid_t server = start(1);
	DBusConnection *c = open_bus();
	check("two.name-owned-by-the-other", owned(c, 1), "never");
	DBusMessage *r = ask(c);
	int who = 0; if (r && !*err_of(r)) dbus_message_get_args(r, NULL, DBUS_TYPE_INT32, &who, DBUS_TYPE_INVALID);
	char seen[64]; snprintf(seen, sizeof seen, "%d against %d", who, server);
	check("two.call-across", who == server, seen);
	r = ask(c);
	check("two.NoReply-when-it-ends", is_error(r, "NoReply"), err_of(r));
	check("two.name-freed-at-its-end", owned(c, 0), "still owned");
	waitpid(server, NULL, 0);
	server = start(0);
	check("two.owned-again", owned(c, 1), "never");
	kill(server, SIGKILL); waitpid(server, NULL, 0);
	check("two.name-freed-when-killed", owned(c, 0), "still owned");
	r = ask(c);
	check("two.call-after-killed", is_error(r, "ServiceUnknown"), err_of(r));
	printf("done %d failed\n", failures);
	return 0;
}
