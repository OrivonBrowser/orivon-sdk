// org.freedesktop.DBus: every method and property, names (owned, queued, replaced, lost) and NoReply.
// The same source runs against dbus-daemon on Linux and against the page's bus.
#include "common.h"

static long request(DBusConnection *c, const char *name, dbus_uint32_t flags) {
	return u_of(bus_call(c, "RequestName", DBUS_TYPE_STRING, &name, DBUS_TYPE_UINT32, &flags, DBUS_TYPE_INVALID));
}
static long release(DBusConnection *c, const char *name) { return u_of(bus_call(c, "ReleaseName", DBUS_TYPE_STRING, &name, DBUS_TYPE_INVALID)); }
static int list_has(DBusMessage *r, const char *want) {
	char **names; int n, found = 0;
	if (!r || !dbus_message_get_args(r, NULL, DBUS_TYPE_ARRAY, DBUS_TYPE_STRING, &names, &n, DBUS_TYPE_INVALID)) return 0;
	for (int i = 0; i < n; i++) found |= !strcmp(names[i], want);
	dbus_free_string_array(names);
	return found;
}
static void methods(DBusConnection *a, DBusConnection *b) {
	const char *ua = dbus_bus_get_unique_name(a), *ub = dbus_bus_get_unique_name(b), *nobody = "org.probe.Nobody", *s = BUS;
	DBusMessage *r;
	check("bus.Hello", ua && ua[0] == ':' && strcmp(ua, ub), ua);
	check("bus.Hello.twice", is_error(bus_call(a, "Hello", DBUS_TYPE_INVALID), "Failed"), "");
	r = bus_call(a, "ListNames", DBUS_TYPE_INVALID);
	check("bus.ListNames", list_has(r, BUS) && list_has(r, ub), err_of(r));
	r = bus_call(a, "ListActivatableNames", DBUS_TYPE_INVALID);
	check("bus.ListActivatableNames", list_has(r, BUS), err_of(r));
	check("bus.NameHasOwner", u_of(bus_call(a, "NameHasOwner", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID)) == 1 && u_of(bus_call(a, "NameHasOwner", DBUS_TYPE_STRING, &nobody, DBUS_TYPE_INVALID)) == 0, "");
	check("bus.GetNameOwner", !strcmp(str_of(bus_call(a, "GetNameOwner", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID)), ub) && !strcmp(str_of(bus_call(a, "GetNameOwner", DBUS_TYPE_STRING, &s, DBUS_TYPE_INVALID)), BUS), "");
	r = bus_call(a, "GetNameOwner", DBUS_TYPE_STRING, &nobody, DBUS_TYPE_INVALID);
	check("bus.GetNameOwner.none", is_error(r, "NameHasNoOwner"), err_of(r));
	r = bus_call(a, "ListQueuedOwners", DBUS_TYPE_STRING, &nobody, DBUS_TYPE_INVALID);
	check("bus.ListQueuedOwners.none", is_error(r, "NameHasNoOwner"), err_of(r));
	dbus_uint32_t zero = 0; const char *dbus = "org.probe.Started";
	bus_call(b, "RequestName", DBUS_TYPE_STRING, &dbus, DBUS_TYPE_UINT32, &zero, DBUS_TYPE_INVALID);
	check("bus.StartServiceByName", u_of(bus_call(a, "StartServiceByName", DBUS_TYPE_STRING, &dbus, DBUS_TYPE_UINT32, &zero, DBUS_TYPE_INVALID)) == 2, "");
	r = bus_call(a, "StartServiceByName", DBUS_TYPE_STRING, &nobody, DBUS_TYPE_UINT32, &zero, DBUS_TYPE_INVALID);
	check("bus.StartServiceByName.none", is_error(r, "ServiceUnknown"), err_of(r));
	DBusMessage *m = dbus_message_new_method_call(BUS, OBJ, BUS, "UpdateActivationEnvironment");
	DBusMessageIter i, d; dbus_message_iter_init_append(m, &i);
	dbus_message_iter_open_container(&i, DBUS_TYPE_ARRAY, "{ss}", &d); dbus_message_iter_close_container(&i, &d);
	r = call(a, m);
	check("bus.UpdateActivationEnvironment", r && !*err_of(r), err_of(r));
	r = bus_call(a, "GetId", DBUS_TYPE_INVALID);
	check("bus.GetId", strlen(str_of(r)) == 32, str_of(r));
	check("bus.GetConnectionUnixUser", u_of(bus_call(a, "GetConnectionUnixUser", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID)) == (long)getuid(), "");
	long pid = u_of(bus_call(a, "GetConnectionUnixProcessID", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID));
	char seen[64]; snprintf(seen, sizeof seen, "%ld against getpid %d", pid, getpid());
	check("bus.GetConnectionUnixProcessID", pid == getpid(), seen);
	r = bus_call(a, "GetConnectionCredentials", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID);
	check("bus.GetConnectionCredentials", r && !strcmp(dbus_message_get_signature(r), "a{sv}"), err_of(r));
	r = bus_call(a, "GetAdtAuditSessionData", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID);
	check("bus.GetAdtAuditSessionData", *err_of(r), err_of(r));
	r = bus_call(a, "GetConnectionSELinuxSecurityContext", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID);
	check("bus.GetConnectionSELinuxSecurityContext", strstr(err_of(r), "SELinuxSecurityContextUnknown") != NULL, err_of(r));
	r = bus_call(a, "GetConnectionAppArmorSecurityContext", DBUS_TYPE_STRING, &ub, DBUS_TYPE_INVALID);
	check("bus.GetConnectionAppArmorSecurityContext", r && !is_error(r, "UnknownMethod"), err_of(r));
	r = bus_call(a, "ReloadConfig", DBUS_TYPE_INVALID);
	check("bus.ReloadConfig", r && !*err_of(r), err_of(r));
	r = bus_call(a, "NoSuchMethod", DBUS_TYPE_INVALID);
	check("bus.unknown-method", is_error(r, "UnknownMethod"), err_of(r));
	r = bus_call(a, "GetNameOwner", DBUS_TYPE_INVALID);
	check("bus.wrong-signature", is_error(r, "InvalidArgs"), err_of(r));
	r = call(a, dbus_message_new_method_call(BUS, OBJ, "org.freedesktop.DBus.Peer", "Ping"));
	check("bus.Peer.Ping", r && !*err_of(r), err_of(r));
	r = call(a, dbus_message_new_method_call(BUS, OBJ, "org.freedesktop.DBus.Peer", "GetMachineId"));
	check("bus.Peer.GetMachineId", strlen(str_of(r)) == 32, err_of(r));
	r = call(a, dbus_message_new_method_call(BUS, OBJ, "org.freedesktop.DBus.Introspectable", "Introspect"));
	check("bus.Introspect", strstr(str_of(r), "BecomeMonitor") && strstr(str_of(r), "NameOwnerChanged"), err_of(r));
	const char *iface = BUS, *prop = "Features", *bad = "Nope";
	m = dbus_message_new_method_call(BUS, OBJ, "org.freedesktop.DBus.Properties", "Get");
	dbus_message_append_args(m, DBUS_TYPE_STRING, &iface, DBUS_TYPE_STRING, &prop, DBUS_TYPE_INVALID);
	r = call(a, m);
	check("bus.Properties.Get.Features", r && !strcmp(dbus_message_get_signature(r), "v"), err_of(r));
	m = dbus_message_new_method_call(BUS, OBJ, "org.freedesktop.DBus.Properties", "Get");
	dbus_message_append_args(m, DBUS_TYPE_STRING, &iface, DBUS_TYPE_STRING, &bad, DBUS_TYPE_INVALID);
	r = call(a, m);
	check("bus.Properties.Get.unknown", is_error(r, "UnknownProperty") || is_error(r, "InvalidArgs"), err_of(r));
	m = dbus_message_new_method_call(BUS, OBJ, "org.freedesktop.DBus.Properties", "GetAll");
	dbus_message_append_args(m, DBUS_TYPE_STRING, &iface, DBUS_TYPE_INVALID);
	r = call(a, m);
	check("bus.Properties.GetAll", r && !strcmp(dbus_message_get_signature(r), "a{sv}"), err_of(r));
	m = dbus_message_new_method_call("org.probe.Nobody", "/x", "org.probe.X", "Y");
	r = call(a, m);
	check("bus.call-nobody", is_error(r, "ServiceUnknown"), err_of(r));
	m = dbus_message_new_method_call(":1.99999", "/x", "org.probe.X", "Y");
	r = call(a, m);
	check("bus.call-gone-unique", is_error(r, "ServiceUnknown"), err_of(r));
}
static void names(DBusConnection *a, DBusConnection *b) {
	const char *n = "org.probe.Name", *ua = dbus_bus_get_unique_name(a), *ub = dbus_bus_get_unique_name(b);
	DBusMessage *m;
	drain(a); drain(b);
	check("name.primary", request(a, n, 0) == 1, "");
	const char *got = "";
	if ((m = next_of(a, "NameAcquired", 500))) dbus_message_get_args(m, NULL, DBUS_TYPE_STRING, &got, DBUS_TYPE_INVALID);
	check("name.acquired-signal", !strcmp(got, n), got);
	check("name.already-owner", request(a, n, 0) == 4, "");
	check("name.queued", request(b, n, 0) == 2, "");
	check("name.ListQueuedOwners", list_has(bus_call(a, "ListQueuedOwners", DBUS_TYPE_STRING, &n, DBUS_TYPE_INVALID), ub), "");
	check("name.exists", request(b, n, 4) == 3, "");
	check("name.not-queued-after-exists", !list_has(bus_call(a, "ListQueuedOwners", DBUS_TYPE_STRING, &n, DBUS_TYPE_INVALID), ub), "");
	check("name.replace-refused", request(b, n, 2) == 2, "");
	check("name.release-by-queued", release(b, n) == 1, "");
	check("name.release-not-owner", release(b, n) == 3, "");
	check("name.release-none", release(b, "org.probe.None") == 2, "");
	check("name.allow-replacement", request(a, n, 1) == 4, "");
	drain(a); drain(b);
	check("name.replaced", request(b, n, 2) == 1, "");
	m = next_of(a, "NameLost", 500);
	check("name.lost-signal", m != NULL, "no NameLost to the replaced owner");
	check("name.replaced-waits", list_has(bus_call(a, "ListQueuedOwners", DBUS_TYPE_STRING, &n, DBUS_TYPE_INVALID), ua), "");
	drain(a);
	check("name.release-primary", release(b, n) == 1, "");
	m = next_of(a, "NameAcquired", 500);
	check("name.queue-takes-over", m != NULL && !strcmp(str_of(bus_call(a, "GetNameOwner", DBUS_TYPE_STRING, &n, DBUS_TYPE_INVALID)), ua), "");
	release(a, n);
	const char *bad[] = { ":1.5", "nodot", "org.freedesktop.DBus", "org..x", "org.1x.y", "" };
	for (int i = 0; i < 6; i++) {
		dbus_uint32_t f = 0;
		DBusMessage *r = bus_call(a, "RequestName", DBUS_TYPE_STRING, &bad[i], DBUS_TYPE_UINT32, &f, DBUS_TYPE_INVALID);
		char id[40]; snprintf(id, sizeof id, "name.invalid.%d", i);
		check(id, is_error(r, "InvalidArgs"), err_of(r));
	}
	// NameOwnerChanged, watched by a third
	DBusConnection *w = open_bus();
	DBusError e; dbus_error_init(&e);
	dbus_bus_add_match(w, "type='signal',member='NameOwnerChanged',arg0='org.probe.Watched'", &e);
	request(a, "org.probe.Watched", 0);
	m = next_of(w, "NameOwnerChanged", 500);
	const char *who = "", *was = "?", *is = "";
	if (m) dbus_message_get_args(m, NULL, DBUS_TYPE_STRING, &who, DBUS_TYPE_STRING, &was, DBUS_TYPE_STRING, &is, DBUS_TYPE_INVALID);
	check("signal.NameOwnerChanged", m && !strcmp(was, "") && !strcmp(is, ua), is);
	dbus_connection_close(w);
}
static void no_reply(DBusConnection *a) {
	DBusConnection *c = open_bus();
	DBusMessage *m = dbus_message_new_method_call(dbus_bus_get_unique_name(c), "/x", "org.probe.X", "Never");
	DBusPendingCall *p = NULL;
	dbus_connection_send_with_reply(a, m, &p, 4000);
	dbus_connection_flush(a);
	DBusMessage *got = next_of(c, "Never", 1000);
	check("route.call-arrives", got && !strcmp(dbus_message_get_sender(got), dbus_bus_get_unique_name(a)), "");
	dbus_connection_close(c); dbus_connection_unref(c);
	dbus_pending_call_block(p);
	DBusMessage *r = dbus_pending_call_steal_reply(p);
	check("route.NoReply", is_error(r, "NoReply"), err_of(r));
}
int main(void) {
	DBusConnection *a = open_bus(), *b = open_bus();
	methods(a, b);
	names(a, b);
	no_reply(a);
	printf("done %d failed\n", failures);
	return 0;
}
