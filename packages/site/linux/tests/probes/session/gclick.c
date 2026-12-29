// A GApplication notification the person clicks: its default action, an app. action, is run, with its target.
#include <gio/gio.h>
#include <stdio.h>

static GApplication *app;

static void opened(GSimpleAction *action, GVariant *target, gpointer data) {
	printf("ok gclick.action-run-with-target %s\n", target ? g_variant_get_string(target, NULL) : "none");
	g_application_release(app);
}
static gboolean give_up(gpointer data) { printf("not ok gclick.action-run-with-target nothing came\n"); g_application_release(app); return G_SOURCE_REMOVE; }
static void activate(GApplication *a, gpointer data) {
	g_autoptr(GNotification) n = g_notification_new("Click me too");
	g_notification_set_body(n, "from a GApplication");
	g_notification_set_default_action_and_target(n, "app.open", "s", "the-file");
	g_notification_add_button(n, "Other", "app.other");
	g_application_send_notification(a, "one", n);
	g_application_hold(a);
	g_timeout_add_seconds(25, give_up, NULL);
}
int main(int argc, char **argv) {
	setvbuf(stdout, NULL, _IOLBF, 0);
	app = g_application_new("org.probe.Click", G_APPLICATION_DEFAULT_FLAGS);
	GSimpleAction *open = g_simple_action_new("open", G_VARIANT_TYPE_STRING);
	g_signal_connect(open, "activate", G_CALLBACK(opened), NULL);
	g_action_map_add_action(G_ACTION_MAP(app), G_ACTION(open));
	g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
	int status = g_application_run(app, argc, argv);
	printf("done %d\n", status);
	return status;
}
