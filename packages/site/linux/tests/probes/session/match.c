// Match rules of every key, unicast signals, monitoring. Same source against dbus-daemon and the page's bus.
#include "common.h"

static DBusConnection *a, *b;
// Sends one signal from a with a string (or a path) as arg0 and arg1; says whether a connection that asked for `rule` got it.
static int heard(const char *rule, const char *path, const char *iface, const char *member, int type0, const char *arg0, const char *arg1, const char *dest) {
	DBusConnection *w = open_bus();
	DBusError e; dbus_error_init(&e);
	char r[1100]; const char *ua = dbus_bus_get_unique_name(a);
	snprintf(r, sizeof r, rule, ua);
	dbus_bus_add_match(w, r, &e);
	if (dbus_error_is_set(&e)) { dbus_connection_close(w); return -1; }
	drain(w);
	DBusMessage *m = dbus_message_new_signal(path, iface, member);
	if (dest) dbus_message_set_destination(m, dest);
	if (arg0) dbus_message_append_args(m, type0, &arg0, DBUS_TYPE_STRING, &arg1, DBUS_TYPE_INVALID);
	dbus_connection_send(a, m, NULL); dbus_connection_flush(a); dbus_message_unref(m);
	DBusMessage *got = next_of(w, member, 250);
	dbus_connection_close(w);
	return got != NULL;
}
#define H(rule, a0, a1) heard(rule, "/org/probe/a/b", "org.probe.Iface", "Sig", DBUS_TYPE_STRING, a0, a1, NULL)
static void expect(const char *id, int got, int want) { char s[32]; snprintf(s, sizeof s, "got %d want %d", got, want); check(id, got == want, s); }
static void rules(void) {
	expect("match.empty", H("", "x", "y"), 1);
	expect("match.type", H("type='signal'", "x", "y"), 1);
	expect("match.type.other", H("type='method_call'", "x", "y"), 0);
	expect("match.sender", H("sender='%s'", "x", "y"), 1);
	expect("match.sender.other", H("sender='org.probe.Nobody'", "x", "y"), 0);
	expect("match.interface", H("interface='org.probe.Iface'", "x", "y"), 1);
	expect("match.interface.other", H("interface='org.probe.Other'", "x", "y"), 0);
	expect("match.member", H("member='Sig'", "x", "y"), 1);
	expect("match.member.other", H("member='Other'", "x", "y"), 0);
	expect("match.path", H("path='/org/probe/a/b'", "x", "y"), 1);
	expect("match.path.parent", H("path='/org/probe/a'", "x", "y"), 0);
	expect("match.path_namespace", H("path_namespace='/org/probe/a'", "x", "y"), 1);
	expect("match.path_namespace.self", H("path_namespace='/org/probe/a/b'", "x", "y"), 1);
	expect("match.path_namespace.root", H("path_namespace='/'", "x", "y"), 1);
	expect("match.path_namespace.prefix", H("path_namespace='/org/prob'", "x", "y"), 0);
	expect("match.arg0", H("arg0='x'", "x", "y"), 1);
	expect("match.arg0.other", H("arg0='z'", "x", "y"), 0);
	expect("match.arg1", H("arg1='y'", "x", "y"), 1);
	expect("match.arg1.other", H("arg1='x'", "x", "y"), 0);
	expect("match.arg2.absent", H("arg2='x'", "x", "y"), 0);
	expect("match.arg63", H("arg63='x'", "x", "y"), 0);
	expect("match.arg0.objectpath", heard("arg0='/x/y'", "/o", "org.probe.Iface", "Sig", DBUS_TYPE_OBJECT_PATH, "/x/y", "y", NULL), 0);
	expect("match.arg0.signature", heard("arg0='as'", "/o", "org.probe.Iface", "Sig", DBUS_TYPE_SIGNATURE, "as", "y", NULL), 0);
	expect("match.arg0path.same", H("arg0path='/aa/bb/'", "/aa/bb/", "y"), 1);
	expect("match.arg0path.parent", H("arg0path='/aa/bb/'", "/aa/", "y"), 1);
	expect("match.arg0path.root", H("arg0path='/aa/bb/'", "/", "y"), 1);
	expect("match.arg0path.child", H("arg0path='/aa/bb/'", "/aa/bb/cc", "y"), 1);
	expect("match.arg0path.sibling", H("arg0path='/aa/bb/'", "/aa/bb", "y"), 0);
	expect("match.arg0path.short", H("arg0path='/aa/bb/'", "/aa/b", "y"), 0);
	expect("match.arg0path.objectpath", heard("arg0path='/x/'", "/o", "org.probe.Iface", "Sig", DBUS_TYPE_OBJECT_PATH, "/x/y", "y", NULL), 1);
	expect("match.arg0namespace", H("arg0namespace='org.probe'", "org.probe.thing", "y"), 1);
	expect("match.arg0namespace.self", H("arg0namespace='org.probe'", "org.probe", "y"), 1);
	expect("match.arg0namespace.prefix", H("arg0namespace='org.probe'", "org.probed", "y"), 0);
	expect("match.eavesdrop", H("eavesdrop='true',member='Sig'", "x", "y"), 1);
	expect("match.quoting", H("arg0='a'\\''b,c'", "a'b,c", "y"), 1);
	expect("match.two-keys", H("member='Sig',arg0='x'", "x", "y"), 1);
	const char *bad[] = { "type='nothing'", "path='rel'", "path='/a',path_namespace='/a'", "arg64='x'", "nokey='1'", "member='a',member='b'", "interface='nodot'", "sender='..'", "arg0", "arg0='open" };
	for (int i = 0; i < 10; i++) {
		DBusMessage *r = bus_call(a, "AddMatch", DBUS_TYPE_STRING, &bad[i], DBUS_TYPE_INVALID);
		char id[40]; snprintf(id, sizeof id, "match.invalid.%d", i);
		check(id, is_error(r, "MatchRuleInvalid"), err_of(r));
	}
	// A signal addressed to one connection reaches it with no rule, and nobody else.
	expect("route.unicast-signal", heard("member='Other'", "/o", "org.probe.Iface", "Sig", DBUS_TYPE_STRING, "x", "y", NULL), 0);
	const char *ub = dbus_bus_get_unique_name(b);
	drain(b);
	DBusMessage *m = dbus_message_new_signal("/o", "org.probe.Iface", "Direct"); dbus_message_set_destination(m, ub);
	dbus_connection_send(a, m, NULL); dbus_connection_flush(a);
	check("route.unicast-delivered", next_of(b, "Direct", 500) != NULL, "");
	const char *rule = "type='signal',member='R'";
	DBusMessage *r = bus_call(a, "RemoveMatch", DBUS_TYPE_STRING, &rule, DBUS_TYPE_INVALID);
	check("match.RemoveMatch.none", is_error(r, "MatchRuleNotFound"), err_of(r));
	bus_call(a, "AddMatch", DBUS_TYPE_STRING, &rule, DBUS_TYPE_INVALID);
	r = bus_call(a, "RemoveMatch", DBUS_TYPE_STRING, &rule, DBUS_TYPE_INVALID);
	check("match.RemoveMatch", r && !*err_of(r), err_of(r));
}
static void monitor(void) {
	DBusConnection *w = open_bus();
	DBusMessage *m = dbus_message_new_method_call(BUS, OBJ, BUS ".Monitoring", "BecomeMonitor");
	DBusMessageIter i, list; dbus_message_iter_init_append(m, &i);
	dbus_message_iter_open_container(&i, DBUS_TYPE_ARRAY, "s", &list); dbus_message_iter_close_container(&i, &list);
	dbus_uint32_t flags = 0; dbus_message_iter_append_basic(&i, DBUS_TYPE_UINT32, &flags);
	DBusMessage *r = call(w, m);
	check("monitor.BecomeMonitor", r && !*err_of(r), err_of(r));
	DBusMessage *lost = next_of(w, "NameLost", 500);
	check("monitor.NameLost", lost != NULL, "");
	drain(w);
	bus_call(a, "GetId", DBUS_TYPE_INVALID);
	DBusMessage *seen = next_of(w, "GetId", 500);
	check("monitor.sees-calls", seen != NULL, "");
	DBusMessage *s = dbus_message_new_signal("/o", "org.probe.Iface", "Watched");
	dbus_connection_send(a, s, NULL); dbus_connection_flush(a);
	check("monitor.sees-signals", next_of(w, "Watched", 500) != NULL, "");
	// a monitor that was told of a descriptor it was not given must not be dropped
	int fd[2]; if (pipe(fd)) return;
	DBusMessage *f = dbus_message_new_method_call(dbus_bus_get_unique_name(b), "/o", "org.probe.Iface", "Fd");
	dbus_message_set_no_reply(f, TRUE);
	dbus_message_append_args(f, DBUS_TYPE_UNIX_FD, &fd[1], DBUS_TYPE_INVALID);
	dbus_connection_send(a, f, NULL); dbus_connection_flush(a);
	DBusMessage *mon = next_of(w, "Fd", 800);
	bus_call(a, "GetId", DBUS_TYPE_INVALID);
	check("monitor.with-descriptor", mon != NULL && next_of(w, "GetId", 800) != NULL && dbus_connection_get_is_connected(w), mon ? "dropped after" : "not seen");
	const char *tx = "type='signal'";
	r = bus_call(a, "Monitoring", DBUS_TYPE_STRING, &tx, DBUS_TYPE_INVALID);
	dbus_connection_close(w);
}
int main(void) {
	a = open_bus(); b = open_bus();
	rules();
	monitor();
	printf("done %d failed\n", failures);
	return 0;
}
