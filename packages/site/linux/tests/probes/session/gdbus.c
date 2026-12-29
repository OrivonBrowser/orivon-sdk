// The bus as a GLib program uses it: owned names, an exported object with properties, a proxy, signals, a
// GApplication activated by a second one, and what GLib asks the portals at start.
#include <gio/gio.h>
#include <stdio.h>
#include <string.h>

static int failures;
static void check(const char *id, int ok, const char *seen) {
	if (ok) printf("ok %s\n", id); else { failures++; printf("not ok %s %s\n", id, seen ? seen : ""); }
	fflush(stdout);
}
static void spin(int ms) { gint64 end = g_get_monotonic_time() + ms * 1000; while (g_get_monotonic_time() < end) g_main_context_iteration(NULL, FALSE); }
static const char xml[] = "<node><interface name='org.probe.Obj'><method name='Echo'><arg type='s' direction='in'/><arg type='s' direction='out'/></method>"
	"<property name='Count' type='u' access='read'/><signal name='Ping'><arg type='s'/></signal></interface></node>";
static void on_call(GDBusConnection *c, const char *s, const char *p, const char *i, const char *m, GVariant *args, GDBusMethodInvocation *inv, gpointer d) {
	const char *text; g_variant_get(args, "(&s)", &text);
	g_dbus_method_invocation_return_value(inv, g_variant_new("(s)", text));
}
static GVariant *on_get(GDBusConnection *c, const char *s, const char *p, const char *i, const char *n, GError **e, gpointer d) { return g_variant_new_uint32(7); }
static const GDBusInterfaceVTable table = { on_call, on_get, NULL, { 0 } };
static int acquired, lost, appeared, vanished, pinged, activated;
static void got(GDBusConnection *c, const char *n, gpointer d) { acquired++; }
static void gone(GDBusConnection *c, const char *n, gpointer d) { lost++; }
static void came(GDBusConnection *c, const char *n, const char *o, gpointer d) { appeared++; }
static void left(GDBusConnection *c, const char *n, gpointer d) { vanished++; }
static void ping(GDBusConnection *c, const char *s, const char *p, const char *i, const char *m, GVariant *a, gpointer d) { pinged++; }
static GAsyncResult *answer;
static void done(GObject *o, GAsyncResult *r, gpointer d) { answer = g_object_ref(r); }
static GDBusConnection *another(void) {
	g_autofree char *address = g_dbus_address_get_for_bus_sync(G_BUS_TYPE_SESSION, NULL, NULL);
	return g_dbus_connection_new_for_address_sync(address, G_DBUS_CONNECTION_FLAGS_AUTHENTICATION_CLIENT | G_DBUS_CONNECTION_FLAGS_MESSAGE_BUS_CONNECTION, NULL, NULL, NULL);
}
static void objects(GDBusConnection *a) {
	g_autoptr(GDBusNodeInfo) node = g_dbus_node_info_new_for_xml(xml, NULL);
	g_dbus_connection_register_object(a, "/org/probe/Obj", node->interfaces[0], &table, NULL, NULL, NULL);
	g_autoptr(GDBusConnection) b = another();
	check("gdbus.second-connection", b != NULL, "");
	if (!b) return;
	guint watch = g_bus_watch_name_on_connection(b, "org.probe.Served", G_BUS_NAME_WATCHER_FLAGS_NONE, came, left, NULL, NULL);
	spin(300);
	check("gdbus.watch-name.vanished-first", vanished == 1 && appeared == 0, "");
	guint own = g_bus_own_name_on_connection(a, "org.probe.Served", G_BUS_NAME_OWNER_FLAGS_NONE, got, gone, NULL, NULL);
	spin(300);
	check("gdbus.own-name", acquired == 1, "");
	check("gdbus.watch-name.appeared", appeared == 1, "");
	g_dbus_connection_signal_subscribe(b, "org.probe.Served", "org.probe.Obj", "Ping", "/org/probe/Obj", NULL, G_DBUS_SIGNAL_FLAGS_NONE, ping, NULL, NULL);
	answer = NULL;
	g_dbus_proxy_new(b, G_DBUS_PROXY_FLAGS_NONE, NULL, "org.probe.Served", "/org/probe/Obj", "org.probe.Obj", NULL, done, NULL);
	for (int k = 0; k < 300 && !answer; k++) spin(10);
	g_autoptr(GDBusProxy) proxy = answer ? g_dbus_proxy_new_finish(answer, NULL) : NULL;
	g_autoptr(GVariant) count = proxy ? g_dbus_proxy_get_cached_property(proxy, "Count") : NULL;
	check("gdbus.proxy.properties", count && g_variant_get_uint32(count) == 7, "no cached property");
	answer = NULL;
	g_dbus_connection_call(b, "org.probe.Served", "/org/probe/Obj", "org.probe.Obj", "Echo", g_variant_new("(s)", "hi"), G_VARIANT_TYPE("(s)"), 0, 3000, NULL, done, NULL);
	for (int k = 0; k < 300 && !answer; k++) spin(10);
	g_autoptr(GVariant) echo = answer ? g_dbus_connection_call_finish(b, answer, NULL) : NULL;
	check("gdbus.call-exported", echo != NULL, "no reply");
	g_dbus_connection_emit_signal(a, NULL, "/org/probe/Obj", "org.probe.Obj", "Ping", g_variant_new("(s)", "x"), NULL);
	spin(300);
	check("gdbus.signal-by-well-known-sender", pinged == 1, "");
	g_bus_unown_name(own);
	spin(300);
	check("gdbus.watch-name.vanished-again", vanished == 2, "");
	g_bus_unwatch_name(watch);
}
static void on_activate(GApplication *app, gpointer d) { activated++; }
static void application(void) {
	g_autoptr(GApplication) app = g_application_new("org.probe.App", G_APPLICATION_DEFAULT_FLAGS);
	g_signal_connect(app, "activate", G_CALLBACK(on_activate), NULL);
	g_autoptr(GError) error = NULL;
	gboolean ok = g_application_register(app, NULL, &error);
	check("gapplication.register", ok && !g_application_get_is_remote(app), error ? error->message : "remote");
	// A second program of the same name finds the first and calls it.
	g_autoptr(GDBusConnection) b = another();
	answer = NULL;
	g_dbus_connection_call(b, "org.probe.App", "/org/probe/App", "org.freedesktop.Application", "Activate", g_variant_new("(a{sv})", NULL), NULL, 0, 3000, NULL, done, NULL);
	for (int k = 0; k < 300 && !answer; k++) spin(10);
	check("gapplication.activate-by-bus", answer && activated == 1, "not activated");
	g_autoptr(GNotification) note = g_notification_new("GLib probe");
	g_notification_set_default_action(note, "app.open");
	g_application_send_notification(app, "one", note);
	spin(1000);
	g_application_withdraw_notification(app, "one");
	spin(300);
	check("gapplication.notification", !g_dbus_connection_is_closed(g_application_get_dbus_connection(app)), "the bus went away");
}
static void startup(void) {
	gint64 from = g_get_monotonic_time();
	g_autoptr(GError) error = NULL;
	gchar **proxies = g_proxy_resolver_lookup(g_proxy_resolver_get_default(), "https://example.org/", NULL, &error);
	check("glib.proxy-resolver", proxies && !strcmp(proxies[0], "direct://"), error ? error->message : "not direct");
	g_strfreev(proxies);
	GNetworkMonitor *net = g_network_monitor_get_default();
	// the portal is asked in the background
	spin(1000);
	char seen[120]; snprintf(seen, sizeof seen, "%s", g_network_monitor_get_network_available(net) ? "" : "says there is no network");
	check("glib.network-monitor", g_network_monitor_get_network_available(net), seen);
	long took = (g_get_monotonic_time() - from) / 1000;
	snprintf(seen, sizeof seen, "%ld ms", took);
	check("glib.startup-asks-quick", took < 2000, seen);
	g_autoptr(GError) open = NULL;
	gboolean launched = g_app_info_launch_default_for_uri("file:///etc/hostname", NULL, &open);
	check("glib.launch-a-file-answers", !launched || !open, open ? open->message : "");
}
int main(void) {
	g_autoptr(GError) error = NULL;
	g_autoptr(GDBusConnection) a = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, &error);
	if (!a) { printf("not ok gdbus.connect %s\n", error->message); return 1; }
	g_dbus_connection_set_exit_on_close(a, FALSE);
	check("gdbus.connect", 1, "");
	startup();
	objects(a);
	application();
	printf("done %d failed\n", failures);
	return 0;
}
