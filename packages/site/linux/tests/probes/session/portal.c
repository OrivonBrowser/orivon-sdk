// The portal and the notification service as a program meets them: settings and their change, addresses, inhibit,
// notifications, and what is refused. Expectations are the interfaces' own sentences (org.freedesktop.portal.*.xml).
// The browser's side is the steps file portal.json: it switches to dark when the program says it waits.
#include "common.h"
#define PORTAL "org.freedesktop.portal.Desktop"
#define PATH "/org/freedesktop/portal/desktop"
#define P(i) "org.freedesktop.portal." i
#define NPATH "/org/freedesktop/Notifications"
#define NIF "org.freedesktop.Notifications"

static DBusConnection *c;
static DBusMessage *make(const char *iface, const char *method) { return dbus_message_new_method_call(PORTAL, PATH, iface, method); }
static void dict_open(DBusMessageIter *it, DBusMessageIter *arr) { dbus_message_iter_open_container(it, 'a', "{sv}", arr); }
static void dict_add(DBusMessageIter *arr, const char *key, int type, const void *value) {
	DBusMessageIter e, v; char sig[2] = { type, 0 };
	dbus_message_iter_open_container(arr, 'e', NULL, &e);
	dbus_message_iter_append_basic(&e, 's', &key);
	dbus_message_iter_open_container(&e, 'v', sig, &v);
	dbus_message_iter_append_basic(&v, type, value);
	dbus_message_iter_close_container(&e, &v);
	dbus_message_iter_close_container(arr, &e);
}
// The variants around a value opened, and the number or string inside.
static long number(DBusMessageIter *i) {
	DBusMessageIter in = *i;
	while (dbus_message_iter_get_arg_type(&in) == 'v') { DBusMessageIter next; dbus_message_iter_recurse(&in, &next); in = next; }
	int t = dbus_message_iter_get_arg_type(&in);
	DBusBasicValue v; memset(&v, 0, sizeof v);
	if (t != 'u' && t != 'i' && t != 'b') return -1;
	dbus_message_iter_get_basic(&in, &v);
	return v.u32;
}
static DBusMessage *setting(const char *method, const char *ns, const char *key) {
	DBusMessage *m = make(P("Settings"), method);
	dbus_message_append_args(m, 's', &ns, 's', &key, DBUS_TYPE_INVALID);
	return call(c, m);
}
static long value_of(DBusMessage *r) {
	DBusMessageIter i;
	return r && !*err_of(r) && dbus_message_iter_init(r, &i) ? number(&i) : -1;
}
#define APPEARANCE "org.freedesktop.appearance"
static int count_namespaces(const char *pattern) {
	DBusMessage *m = make(P("Settings"), "ReadAll");
	DBusMessageIter it, arr; dbus_message_iter_init_append(m, &it);
	dbus_message_iter_open_container(&it, 'a', "s", &arr);
	if (pattern) dbus_message_iter_append_basic(&arr, 's', &pattern);
	dbus_message_iter_close_container(&it, &arr);
	DBusMessage *r = call(c, m);
	if (!r || *err_of(r)) return -1;
	DBusMessageIter i, list; dbus_message_iter_init(r, &i); dbus_message_iter_recurse(&i, &list);
	int n = 0; while (dbus_message_iter_get_arg_type(&list) == 'e') { n++; dbus_message_iter_next(&list); }
	return n;
}
static void settings(void) {
	long scheme = value_of(setting("ReadOne", APPEARANCE, "color-scheme"));
	check("portal.Settings.ReadOne", scheme >= 0 && scheme <= 2, "");
	DBusMessage *r = setting("Read", APPEARANCE, "color-scheme");
	DBusMessageIter i, v; int twice = 0;
	if (r && !*err_of(r) && dbus_message_iter_init(r, &i) && dbus_message_iter_get_arg_type(&i) == 'v') { dbus_message_iter_recurse(&i, &v); twice = dbus_message_iter_get_arg_type(&v) == 'v'; }
	check("portal.Settings.Read.wrapped-twice", twice && value_of(r) == scheme, err_of(r));
	r = setting("ReadOne", APPEARANCE, "no-such-key");
	check("portal.Settings.NotFound", !strcmp(err_of(r), P("Error.NotFound")), err_of(r));
	check("portal.Settings.contrast", value_of(setting("ReadOne", APPEARANCE, "contrast")) >= 0, "");
	check("portal.Settings.reduced-motion", value_of(setting("ReadOne", APPEARANCE, "reduced-motion")) >= 0, "");
	r = setting("ReadOne", APPEARANCE, "accent-color");
	printf("accent: %s %s\n", r && !*err_of(r) ? "given" : "absent", err_of(r));
	check("portal.Settings.ReadOne.gnome-font", *err_of(setting("ReadOne", "org.gnome.desktop.interface", "font-name")) == 0, "");
	int all = count_namespaces(NULL);
	check("portal.Settings.ReadAll.empty", all == 3, "");
	check("portal.Settings.ReadAll.blank", count_namespaces("") == 3, "");
	check("portal.Settings.ReadAll.glob", count_namespaces("org.gnome.*") == 2, "");
	check("portal.Settings.ReadAll.exact", count_namespaces(APPEARANCE) == 1, "");
	check("portal.Settings.ReadAll.none", count_namespaces("org.nothing") == 0, "");
	DBusError e; dbus_error_init(&e);
	dbus_bus_add_match(c, "type='signal',interface='" P("Settings") "',member='SettingChanged',arg0='" APPEARANCE "',arg1='color-scheme'", &e);
	drain(c);
	printf("waiting-change\n"); fflush(stdout);
	DBusMessage *s = next_of(c, "SettingChanged", 90000);
	long now = -1;
	if (s) { DBusMessageIter a; dbus_message_iter_init(s, &a); dbus_message_iter_next(&a); dbus_message_iter_next(&a); now = number(&a); }
	char seen[80]; snprintf(seen, sizeof seen, "was %ld, told %ld, reads %ld", scheme, now, value_of(setting("ReadOne", APPEARANCE, "color-scheme")));
	check("portal.Settings.SettingChanged", now == 1 && value_of(setting("ReadOne", APPEARANCE, "color-scheme")) == 1, seen);
}
// Starts a request made by `m` (its parent window and options appended here) and answers its Response code, -1 none.
static char handle[300];
static long response(int ms) {
	DBusMessage *s;
	while ((s = next_of(c, "Response", ms))) {
		if (!strcmp(dbus_message_get_path(s), handle)) { DBusMessageIter i; dbus_message_iter_init(s, &i); dbus_uint32_t u; dbus_message_iter_get_basic(&i, &u); return u; }
	}
	return -1;
}
static const char *started(DBusMessage *r) {
	const char *p = "";
	handle[0] = 0;
	if (r && !*err_of(r) && dbus_message_get_args(r, NULL, 'o', &p, DBUS_TYPE_INVALID)) snprintf(handle, sizeof handle, "%s", p);
	return handle;
}
static DBusMessage *open_uri(const char *uri, const char *token) {
	DBusMessage *m = make(P("OpenURI"), "OpenURI");
	const char *parent = "";
	DBusMessageIter it, d; dbus_message_iter_init_append(m, &it);
	dbus_message_iter_append_basic(&it, 's', &parent); dbus_message_iter_append_basic(&it, 's', &uri);
	dict_open(&it, &d);
	if (token) dict_add(&d, "handle_token", 's', &token);
	dbus_message_iter_close_container(&it, &d);
	return call(c, m);
}
static void uris(void) {
	const char *names[] = { "http", "https", "mailto", "file", "orivon", "ftp" };
	for (int k = 0; k < 6; k++) {
		DBusMessage *m = make(P("OpenURI"), "SchemeSupported");
		DBusMessageIter it, d; dbus_message_iter_init_append(m, &it);
		dbus_message_iter_append_basic(&it, 's', &names[k]);
		dict_open(&it, &d); dbus_message_iter_close_container(&it, &d);
		DBusMessage *r = call(c, m);
		char id[64]; snprintf(id, sizeof id, "portal.OpenURI.SchemeSupported.%s", names[k]);
		check(id, u_of(r) == (k < 3), err_of(r));
	}
	const char *bad[] = { "file:///etc/passwd", "orivon://settings", "not an address", "javascript:alert(1)", "data:text/html,x", "" };
	for (int k = 0; k < 6; k++) {
		started(open_uri(bad[k], NULL));
		char id[64], seen[320]; snprintf(id, sizeof id, "portal.OpenURI.refused.%d", k);
		long got = response(1500); snprintf(seen, sizeof seen, "response %ld for %s", got, bad[k]);
		check(id, got == 2, seen);
	}
	const char *name = dbus_bus_get_unique_name(c);
	char want[200], who[40]; snprintf(who, sizeof who, "%s", name + 1); for (char *p = who; *p; p++) if (*p == '.') *p = '_';
	snprintf(want, sizeof want, PATH "/request/%s/mine", who);
	started(open_uri("file:///x", "mine"));
	check("portal.Request.path", !strcmp(handle, want), handle);
	response(1000);
	DBusMessage *r = open_uri("http://example.org/", "a/b");
	check("portal.Request.bad-token", is_error(r, "InvalidArgs"), err_of(r));
}
static void refused(const char *id, DBusMessage *m, int second_is_dict) {
	DBusMessageIter it, d; dbus_message_iter_init_append(m, &it);
	const char *empty = ""; dbus_message_iter_append_basic(&it, 's', &empty);
	if (!second_is_dict) return;
	dict_open(&it, &d); dbus_message_iter_close_container(&it, &d);
	started(call(c, m));
	long got = response(1500); char seen[32]; snprintf(seen, sizeof seen, "response %ld", got);
	check(id, got == 2, seen);
}
static DBusMessage *inhibit(dbus_uint32_t flags, const char *token) {
	DBusMessage *m = make(P("Inhibit"), "Inhibit");
	const char *parent = "";
	DBusMessageIter it, d; dbus_message_iter_init_append(m, &it);
	dbus_message_iter_append_basic(&it, 's', &parent); dbus_message_iter_append_basic(&it, 'u', &flags);
	dict_open(&it, &d); if (token) dict_add(&d, "handle_token", 's', &token); dbus_message_iter_close_container(&it, &d);
	return call(c, m);
}
static DBusMessage *close_request(DBusConnection *on, const char *path) {
	return call(on, dbus_message_new_method_call(PORTAL, path, P("Request"), "Close"));
}
static void others(void) {
	refused("portal.Screenshot.Screenshot", make(P("Screenshot"), "Screenshot"), 1);
	refused("portal.Screenshot.PickColor", make(P("Screenshot"), "PickColor"), 1);
	started(inhibit(8, "keep"));
	check("portal.Inhibit.Inhibit", response(1500) == 0, handle);
	DBusMessage *r = inhibit(8, "keep");
	check("portal.Request.same-token-open", *err_of(r), "a second request at an open handle was taken");
	DBusConnection *other = open_bus();
	r = close_request(other, handle);
	check("portal.Request.Close.by-another", is_error(r, "AccessDenied"), err_of(r));
	dbus_connection_close(other);
	r = close_request(c, handle);
	check("portal.Request.Close", r && !*err_of(r), err_of(r));
	r = close_request(c, handle);
	check("portal.Request.Close.twice", *err_of(r), "closed twice");
	int n = 0; while (n < 40) { r = inhibit(1, NULL); if (!r || *err_of(r)) break; n++; }
	check("portal.Request.limit-32", n == 32 && is_error(r, "LimitsExceeded"), err_of(r));
	DBusMessage *m = make(P("ProxyResolver"), "Lookup");
	const char *u = "https://example.org/"; dbus_message_append_args(m, 's', &u, DBUS_TYPE_INVALID);
	r = call(c, m);
	char **list; int ln = 0;
	check("portal.ProxyResolver.Lookup", r && dbus_message_get_args(r, NULL, 'a', 's', &list, &ln, DBUS_TYPE_INVALID) && ln == 1 && !strcmp(list[0], "direct://"), err_of(r));
	const char *absent[] = { "MemoryMonitor", "Print", "Email", "Account", "Background", "Secret", "Camera", "Location", "Trash", "GameMode", "Realtime", "Wallpaper", "PowerProfileMonitor", "DynamicLauncher", "GlobalShortcuts", "ScreenCast", "RemoteDesktop", "InputCapture", "Usb", "FileTransfer", "Documents" };
	for (int k = 0; k < 21; k++) {
		char iface[80], id[96]; snprintf(iface, sizeof iface, P("%s"), absent[k]);
		r = call(c, make(iface, "Probe"));
		snprintf(id, sizeof id, "portal.absent.%s", absent[k]);
		check(id, is_error(r, "UnknownInterface") || is_error(r, "UnknownMethod"), err_of(r));
	}
}
static dbus_uint32_t notify(dbus_uint32_t replaces, int timeout) {
	DBusMessage *m = dbus_message_new_method_call(NIF, NPATH, NIF, "Notify");
	const char *app = "probe", *icon = "", *sum = "Probe", *body = "a notification of the probe", *def = "default", *lab = "Open";
	DBusMessageIter it, a, d; dbus_message_iter_init_append(m, &it);
	dbus_message_iter_append_basic(&it, 's', &app); dbus_message_iter_append_basic(&it, 'u', &replaces);
	dbus_message_iter_append_basic(&it, 's', &icon); dbus_message_iter_append_basic(&it, 's', &sum); dbus_message_iter_append_basic(&it, 's', &body);
	dbus_message_iter_open_container(&it, 'a', "s", &a); dbus_message_iter_append_basic(&a, 's', &def); dbus_message_iter_append_basic(&a, 's', &lab); dbus_message_iter_close_container(&it, &a);
	dict_open(&it, &d); dbus_message_iter_close_container(&it, &d);
	dbus_message_iter_append_basic(&it, 'i', &timeout);
	DBusMessage *r = call(c, m);
	return r && !*err_of(r) ? u_of(r) : 0;
}
static int closed_with(dbus_uint32_t id, int ms) {
	DBusMessage *s;
	while ((s = next_of(c, "NotificationClosed", ms))) {
		dbus_uint32_t i = 0, why = 0; dbus_message_get_args(s, NULL, 'u', &i, 'u', &why, DBUS_TYPE_INVALID);
		if (i == id) return why;
	}
	return -1;
}
static void notifications(void) {
	DBusError e; dbus_error_init(&e);
	DBusMessage *r = call(c, dbus_message_new_method_call(NIF, NPATH, NIF, "GetCapabilities"));
	check("notify.GetCapabilities", r && !strcmp(dbus_message_get_signature(r), "as"), err_of(r));
	r = call(c, dbus_message_new_method_call(NIF, NPATH, NIF, "GetServerInformation"));
	check("notify.GetServerInformation", r && !strcmp(dbus_message_get_signature(r), "ssss"), err_of(r));
	drain(c);
	dbus_uint32_t a = notify(0, -1), b = notify(a, -1);
	check("notify.Notify.id", a != 0, "no id");
	check("notify.replaces-id", b == a, "another id");
	int early = closed_with(a, 1500);
	char seen[32]; snprintf(seen, sizeof seen, "closed with %d", early);
	check("notify.stays", early == -1, seen);
	DBusMessage *m = dbus_message_new_method_call(NIF, NPATH, NIF, "CloseNotification");
	dbus_message_append_args(m, 'u', &a, DBUS_TYPE_INVALID);
	r = call(c, m);
	int why = closed_with(a, 2000); snprintf(seen, sizeof seen, "reason %d", why);
	check("notify.CloseNotification", r && !*err_of(r) && why == 3, seen);
	dbus_uint32_t t = notify(0, 700);
	why = closed_with(t, 4000); snprintf(seen, sizeof seen, "reason %d", why);
	check("notify.expire_timeout", why == 1, seen);
	dbus_uint32_t gone = 999999;
	m = dbus_message_new_method_call(NIF, NPATH, NIF, "CloseNotification");
	dbus_message_append_args(m, 'u', &gone, DBUS_TYPE_INVALID);
	check("notify.CloseNotification.unknown", call(c, m) != NULL, "no reply");
	// the portal's way: add, replace, remove
	m = make(P("Notification"), "AddNotification");
	const char *id = "one", *title = "Portal probe";
	DBusMessageIter it, d; dbus_message_iter_init_append(m, &it);
	dbus_message_iter_append_basic(&it, 's', &id); dict_open(&it, &d); dict_add(&d, "title", 's', &title); dbus_message_iter_close_container(&it, &d);
	DBusMessage *copy = dbus_message_copy(m);
	r = call(c, m);
	check("portal.Notification.AddNotification", r && !*err_of(r), err_of(r));
	r = call(c, copy);
	check("portal.Notification.AddNotification.again", r && !*err_of(r), err_of(r));
	m = make(P("Notification"), "RemoveNotification");
	dbus_message_append_args(m, 's', &id, DBUS_TYPE_INVALID);
	r = call(c, m);
	check("portal.Notification.RemoveNotification", r && !*err_of(r), err_of(r));
}
int main(void) {
	c = open_bus();
	DBusError e; dbus_error_init(&e);
	dbus_bus_add_match(c, "type='signal',sender='" PORTAL "'", &e);
	settings();
	uris();
	others();
	notifications();
	printf("done %d failed\n", failures);
	return 0;
}
