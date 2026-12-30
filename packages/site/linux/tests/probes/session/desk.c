// A desktop for the browser under test, on this computer's session bus: it takes its notifications and its requests to
// keep the screen awake, writes each to the log, and clicks every notification once. Built here with gio.
#include <gio/gio.h>
#include <stdio.h>
#include <unistd.h>

static const char *XML =
	"<node>"
	"<interface name='org.freedesktop.Notifications'>"
	"<method name='GetCapabilities'><arg type='as' direction='out'/></method>"
	"<method name='GetServerInformation'><arg type='s' direction='out'/><arg type='s' direction='out'/><arg type='s' direction='out'/><arg type='s' direction='out'/></method>"
	"<method name='Notify'><arg type='s' direction='in'/><arg type='u' direction='in'/><arg type='s' direction='in'/><arg type='s' direction='in'/><arg type='s' direction='in'/><arg type='as' direction='in'/><arg type='a{sv}' direction='in'/><arg type='i' direction='in'/><arg type='u' direction='out'/></method>"
	"<method name='CloseNotification'><arg type='u' direction='in'/></method>"
	"<signal name='ActionInvoked'><arg type='u'/><arg type='s'/></signal>"
	"<signal name='NotificationClosed'><arg type='u'/><arg type='u'/></signal>"
	"</interface>"
	"<interface name='org.freedesktop.ScreenSaver'>"
	"<method name='Inhibit'><arg type='s' direction='in'/><arg type='s' direction='in'/><arg type='u' direction='out'/></method>"
	"<method name='UnInhibit'><arg type='u' direction='in'/></method>"
	"</interface>"
	"</node>";

static GDBusConnection *bus;
static guint last;

static void say(const char *line) { printf("%" G_GINT64_FORMAT " %s\n", g_get_monotonic_time() / 100000, line); fflush(stdout); }

static gboolean click(gpointer id) {
	say("desk clicked");
	g_dbus_connection_emit_signal(bus, NULL, "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "ActionInvoked", g_variant_new("(us)", GPOINTER_TO_UINT(id), "default"), NULL);
	g_dbus_connection_emit_signal(bus, NULL, "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "NotificationClosed", g_variant_new("(uu)", GPOINTER_TO_UINT(id), 2), NULL);
	return G_SOURCE_REMOVE;
}

static void called(GDBusConnection *c, const gchar *from, const gchar *path, const gchar *interface, const gchar *method, GVariant *args, GDBusMethodInvocation *call, gpointer data) {
	g_autofree gchar *seen = g_variant_print(args, FALSE);
	g_autofree gchar *line = g_strdup_printf("desk %s %.300s", method, seen);
	say(line);
	if (!g_strcmp0(method, "GetCapabilities")) {
		const gchar *can[] = { "body", "actions", NULL };
		g_dbus_method_invocation_return_value(call, g_variant_new("(^as)", can));
	} else if (!g_strcmp0(method, "GetServerInformation")) g_dbus_method_invocation_return_value(call, g_variant_new("(ssss)", "desk", "probe", "1", "1.2"));
	else if (!g_strcmp0(method, "Notify")) {
		g_dbus_method_invocation_return_value(call, g_variant_new("(u)", ++last));
		g_timeout_add(2500, click, GUINT_TO_POINTER(last));
	} else if (!g_strcmp0(method, "Inhibit")) g_dbus_method_invocation_return_value(call, g_variant_new("(u)", ++last));
	else g_dbus_method_invocation_return_value(call, NULL);
}

static const GDBusInterfaceVTable table = { called, NULL, NULL, { 0 } };

int main(void) {
	bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, NULL);
	if (!bus) return 1;
	GDBusNodeInfo *node = g_dbus_node_info_new_for_xml(XML, NULL);
	g_dbus_connection_register_object(bus, "/org/freedesktop/Notifications", node->interfaces[0], &table, NULL, NULL, NULL);
	g_dbus_connection_register_object(bus, "/org/freedesktop/ScreenSaver", node->interfaces[1], &table, NULL, NULL, NULL);
	g_dbus_connection_register_object(bus, "/ScreenSaver", node->interfaces[1], &table, NULL, NULL, NULL);
	g_bus_own_name_on_connection(bus, "org.freedesktop.Notifications", G_BUS_NAME_OWNER_FLAGS_NONE, NULL, NULL, NULL, NULL);
	g_bus_own_name_on_connection(bus, "org.freedesktop.ScreenSaver", G_BUS_NAME_OWNER_FLAGS_NONE, NULL, NULL, NULL, NULL);
	say("desk ready");
	g_main_loop_run(g_main_loop_new(NULL, FALSE));
	return 0;
}
