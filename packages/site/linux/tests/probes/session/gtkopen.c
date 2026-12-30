#include <gtk/gtk.h>
#include <stdio.h>
static void response(GDBusConnection *c, const char *s, const char *p, const char *i, const char *m, GVariant *a, gpointer d) {
	guint code; g_variant_get(a, "(u@a{sv})", &code, NULL);
	printf(code == 0 ? "ok gtk.open-after-click\n" : "not ok gtk.open-after-click response %u\n", code);
	printf("done %d failed\n", code != 0); fflush(stdout); exit(0);
}
static void clicked(GtkWidget *b, gpointer w) {
	g_autoptr(GError) e = NULL;
	printf("clicked\n"); fflush(stdout);
	if (!gtk_show_uri_on_window(GTK_WINDOW(w), "http://127.0.0.1:9/after-click", GDK_CURRENT_TIME, &e)) printf("not ok gtk.open-after-click %s\n", e->message);
	fflush(stdout);
}
int main(int argc, char **argv) {
	gtk_init(&argc, &argv);
	GDBusConnection *c = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, NULL);
	g_dbus_connection_signal_subscribe(c, NULL, "org.freedesktop.portal.Request", "Response", NULL, NULL, G_DBUS_SIGNAL_FLAGS_NONE, response, NULL, NULL);
	GtkWidget *w = gtk_window_new(GTK_WINDOW_TOPLEVEL), *b = gtk_button_new_with_label("open");
	gtk_window_maximize(GTK_WINDOW(w));
	g_signal_connect(b, "clicked", G_CALLBACK(clicked), w);
	gtk_container_add(GTK_CONTAINER(w), b);
	gtk_widget_show_all(w);
	printf("ready\n"); fflush(stdout);
	gtk_main();
	return 0;
}
