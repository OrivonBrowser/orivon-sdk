// Every type of the wire format from one connection to another, descriptors, and the sizes and counts that are limits.
#include "common.h"
#include <fcntl.h>
#include <sys/mman.h>
#include <time.h>

static DBusConnection *a, *b;
// Sends m from a to b and hands back what b got.
static DBusMessage *across(DBusMessage *m) {
	dbus_message_set_destination(m, dbus_bus_get_unique_name(b));
	dbus_message_set_no_reply(m, TRUE);
	dbus_connection_send(a, m, NULL); dbus_connection_flush(a); dbus_message_unref(m);
	return next_of(b, "T", 3000);
}
static DBusMessage *msg(void) { return dbus_message_new_method_call(NULL, "/o", "org.probe.I", "T"); }
static void basic(const char *id, int type, const void *value, size_t size) {
	DBusMessage *m = msg();
	dbus_message_append_args(m, type, value, DBUS_TYPE_INVALID);
	DBusMessage *r = across(m);
	DBusBasicValue got; memset(&got, 0, sizeof got);
	DBusMessageIter i;
	int ok = r && dbus_message_iter_init(r, &i) && dbus_message_iter_get_arg_type(&i) == type;
	if (ok) {
		dbus_message_iter_get_basic(&i, &got);
		if (type == 's' || type == 'o' || type == 'g') ok = !strcmp(got.str, *(const char **)value);
		else ok = !memcmp(&got, value, size);
	}
	check(id, ok, r ? "other value" : "nothing came");
}
static void types(void) {
	unsigned char y = 250; dbus_bool_t t = TRUE; dbus_int16_t n = -32768; dbus_uint16_t q = 65535;
	dbus_int32_t i = -2147483647 - 1; dbus_uint32_t u = 4294967295u; dbus_int64_t x = -9223372036854775807LL - 1;
	dbus_uint64_t tt = 18446744073709551615ULL; double d = -1.5e300; const char *s = "h\xc3\xa9llo \xf0\x9f\x98\x80", *o = "/a/b_1", *g = "a{sv}(ii)", *e = "";
	basic("type.byte", 'y', &y, 1); basic("type.boolean", 'b', &t, 4); basic("type.int16", 'n', &n, 2); basic("type.uint16", 'q', &q, 2);
	basic("type.int32", 'i', &i, 4); basic("type.uint32", 'u', &u, 4); basic("type.int64", 'x', &x, 8); basic("type.uint64", 't', &tt, 8);
	basic("type.double", 'd', &d, 8); basic("type.string", 's', &s, 0); basic("type.object-path", 'o', &o, 0); basic("type.signature", 'g', &g, 0);
	basic("type.string.empty", 's', &e, 0);
	// containers: a{sv} holding a struct, an array of arrays, an empty array of 8-byte items, a variant in a variant
	DBusMessage *m = msg();
	DBusMessageIter it, arr, ent, var, st, in;
	const char *key = "k"; double dv = 2.5;
	dbus_message_iter_init_append(m, &it);
	dbus_message_iter_open_container(&it, 'a', "{sv}", &arr);
	dbus_message_iter_open_container(&arr, 'e', NULL, &ent);
	dbus_message_iter_append_basic(&ent, 's', &key);
	dbus_message_iter_open_container(&ent, 'v', "(yd)", &var);
	dbus_message_iter_open_container(&var, 'r', NULL, &st);
	dbus_message_iter_append_basic(&st, 'y', &y); dbus_message_iter_append_basic(&st, 'd', &dv);
	dbus_message_iter_close_container(&var, &st); dbus_message_iter_close_container(&ent, &var);
	dbus_message_iter_close_container(&arr, &ent); dbus_message_iter_close_container(&it, &arr);
	dbus_message_iter_open_container(&it, 'a', "t", &arr); dbus_message_iter_close_container(&it, &arr);
	dbus_message_iter_open_container(&it, 'v', "v", &var);
	dbus_message_iter_open_container(&var, 'v', "ai", &in);
	DBusMessageIter ints; dbus_message_iter_open_container(&in, 'a', "i", &ints); dbus_message_iter_append_basic(&ints, 'i', &i);
	dbus_message_iter_close_container(&in, &ints); dbus_message_iter_close_container(&var, &in); dbus_message_iter_close_container(&it, &var);
	DBusMessage *r = across(m);
	check("type.containers", r && !strcmp(dbus_message_get_signature(r), "a{sv}atv"), r ? dbus_message_get_signature(r) : "nothing came");
	m = msg(); r = across(m);
	check("wire.empty-body", r && !*dbus_message_get_signature(r), "");
}
static void bytes(const char *id, size_t len, int want) {
	unsigned char *data = malloc(len ? len : 1); for (size_t k = 0; k < len; k++) data[k] = k * 7;
	DBusMessage *m = msg();
	const unsigned char *p = data;
	dbus_message_append_args(m, 'a', 'y', &p, (int)len, DBUS_TYPE_INVALID);
	dbus_message_set_destination(m, dbus_bus_get_unique_name(b));
	DBusPendingCall *pend = NULL;
	dbus_connection_send_with_reply(a, m, &pend, 20000); dbus_connection_flush(a);
	DBusMessage *got = NULL, *err = NULL;
	time_t end = time(NULL) + 25;
	while (time(NULL) < end && !got && !err) {
		dbus_connection_read_write(a, 5); dbus_connection_read_write(b, 5);
		DBusMessage *x;
		while ((x = dbus_connection_pop_message(b))) { if (dbus_message_is_method_call(x, "org.probe.I", "T")) got = x; else dbus_message_unref(x); }
		if (dbus_pending_call_get_completed(pend)) err = dbus_pending_call_steal_reply(pend);
		while (dbus_connection_dispatch(a) == DBUS_DISPATCH_DATA_REMAINS) {}
	}
	int ok = 0; char seen[200] = "nothing";
	if (got) {
		const unsigned char *back; int n = 0;
		dbus_message_get_args(got, NULL, 'a', 'y', &back, &n, DBUS_TYPE_INVALID);
		ok = want && n == (int)len && !memcmp(back, data, len);
		snprintf(seen, sizeof seen, "got %d bytes", n);
		DBusMessage *rep = dbus_message_new_method_return(got); dbus_connection_send(b, rep, NULL); dbus_connection_flush(b);
	} else if (err) { ok = !want && is_error(err, "LimitsExceeded"); snprintf(seen, sizeof seen, "%s", err_of(err)); }
	check(id, ok && dbus_connection_get_is_connected(a) && dbus_connection_get_is_connected(b), seen);
	drain(a); drain(b); free(data);
}
static void descriptors(void) {
	int p[2]; if (pipe(p)) return;
	DBusMessage *m = msg();
	dbus_message_append_args(m, 'h', &p[1], DBUS_TYPE_INVALID);
	DBusMessage *r = across(m);
	int fd = -1; char buf[8] = "";
	if (r && dbus_message_get_args(r, NULL, 'h', &fd, DBUS_TYPE_INVALID)) {
		close(p[1]);
		if (write(fd, "pipe!", 5) == 5) { close(fd); if (read(p[0], buf, 7) < 0) buf[0] = 0; }
	}
	check("fd.pipe", !strcmp(buf, "pipe!"), r ? buf : "nothing came");
	int m2 = memfd_create("x", 0);
	if (m2 < 0) { check("fd.memfd", 0, "no memfd"); } else {
		if (ftruncate(m2, 4096)) {}
		char *map = mmap(NULL, 4096, PROT_READ | PROT_WRITE, MAP_SHARED, m2, 0);
		if (map != MAP_FAILED) strcpy(map, "mapped");
		m = msg(); dbus_message_append_args(m, 'h', &m2, DBUS_TYPE_INVALID);
		r = across(m); fd = -1; memset(buf, 0, sizeof buf);
		if (r && dbus_message_get_args(r, NULL, 'h', &fd, DBUS_TYPE_INVALID)) if (pread(fd, buf, 7, 0) < 0) buf[0] = 0;
		check("fd.memfd", !strcmp(buf, "mapped"), r ? buf : "nothing came");
	}
	// 16 in one message
	m = msg(); DBusMessageIter it; dbus_message_iter_init_append(m, &it);
	int nul = open("/dev/null", O_WRONLY); int q[2]; if (pipe(q)) return;
	for (int k = 0; k < 16; k++) dbus_message_iter_append_basic(&it, 'h', &q[1]);
	r = across(m);
	int count = 0; if (r) { DBusMessageIter ri; if (dbus_message_iter_init(r, &ri)) do count++; while (dbus_message_iter_next(&ri)); }
	char s[32]; snprintf(s, sizeof s, "%d", count);
	check("fd.sixteen", count == 16, s);
	// a file descriptor the bus cannot hand on is answered with an error, and the bus goes on
	if (nul >= 0) {
		m = dbus_message_new_method_call(dbus_bus_get_unique_name(b), "/o", "org.probe.I", "T");
		dbus_message_append_args(m, 'h', &nul, DBUS_TYPE_INVALID);
		r = call(a, m);
		check("fd.dev-null", is_error(r, "NotSupported") || next_of(b, "T", 500) != NULL, err_of(r));
	}
}
static void limits(void) {
	DBusError e; dbus_error_init(&e);
	DBusConnection *w = open_bus();
	int k; char rule[64];
	for (k = 0; k < 600; k++) {
		snprintf(rule, sizeof rule, "member='M%d'", k);
		DBusMessage *r = bus_call(w, "AddMatch", 's', &(const char *){ rule }, DBUS_TYPE_INVALID);
		if (!r || *err_of(r)) break;
	}
	char s[32]; snprintf(s, sizeof s, "%d", k);
	check("limit.match-rules", k == 512, s);
	for (k = 0; k < 100; k++) {
		snprintf(rule, sizeof rule, "org.probe.N%d", k); const char *p = rule; dbus_uint32_t f = 0;
		DBusMessage *r = bus_call(w, "RequestName", 's', &p, 'u', &f, DBUS_TYPE_INVALID);
		if (!r || *err_of(r)) break;
	}
	snprintf(s, sizeof s, "%d", k);
	check("limit.names", k == 64, s);
	dbus_connection_close(w);
	DBusConnection *many[70]; int n = 0;
	for (n = 0; n < 70; n++) {
		DBusError err; dbus_error_init(&err);
		many[n] = dbus_bus_get_private(DBUS_BUS_SESSION, &err);
		if (!many[n]) break;
		dbus_connection_set_exit_on_disconnect(many[n], FALSE);
	}
	snprintf(s, sizeof s, "%d", n + 2);
	// of one program, 64 connections in all
	check("limit.connections-of-a-program", n + 2 == 64, s);
	for (k = 0; k < n; k++) dbus_connection_close(many[k]);
	DBusMessage *r = bus_call(a, "GetId", DBUS_TYPE_INVALID);
	check("limit.bus-goes-on", r && !*err_of(r), err_of(r));
}
int main(void) {
	a = open_bus(); b = open_bus();
	types();
	bytes("size.0", 0, 1);
	bytes("size.64k", 65536, 1);
	bytes("size.7M", 7 << 20, 1);
	descriptors();
	limits();
	bytes("size.9M", 9 << 20, 0);
	bytes("size.31M", 31 << 20, 0);
	DBusMessage *r = bus_call(a, "GetId", DBUS_TYPE_INVALID);
	check("size.bus-goes-on", r && !*err_of(r), err_of(r));
	printf("done %d failed\n", failures);
	return 0;
}
