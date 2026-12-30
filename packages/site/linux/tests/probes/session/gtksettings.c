// What a GTK program is told of the person's appearance, and whether it is told of a change. The steps file
// portal.json switches to dark when the program says it waits.
#include <gtk/gtk.h>
#include <stdio.h>
static void show(const char *when) {
	GtkSettings *s = gtk_settings_get_default();
	g_autofree char *theme = NULL, *font = NULL, *icons = NULL; gboolean animations = 0; int dpi = 0;
	g_object_get(s, "gtk-theme-name", &theme, "gtk-font-name", &font, "gtk-icon-theme-name", &icons, "gtk-enable-animations", &animations, "gtk-xft-dpi", &dpi, NULL);
	printf("%s theme=%s font=%s icons=%s animations=%d dpi=%d\n", when, theme, font, icons, animations, dpi);
	fflush(stdout);
}
static int told;
static void changed(GObject *o, GParamSpec *p, gpointer d) { told = 1; }
static void spin(int ms) { gint64 end = g_get_monotonic_time() + ms * 1000L; while (g_get_monotonic_time() < end) { g_main_context_iteration(NULL, FALSE); g_usleep(5000); } }
int main(int argc, char **argv) {
#if GTK_MAJOR_VERSION == 3
	gtk_init(&argc, &argv);
	GtkWidget *w = gtk_window_new(GTK_WINDOW_TOPLEVEL);
	gtk_container_add(GTK_CONTAINER(w), gtk_button_new_with_label("probe"));
	gtk_widget_show_all(w);
#else
	gtk_init();
	GtkWidget *w = gtk_window_new();
	gtk_window_set_child(GTK_WINDOW(w), gtk_button_new_with_label("probe"));
	gtk_window_present(GTK_WINDOW(w));
#endif
	spin(1500);
	show("at-start");
	g_signal_connect(gtk_settings_get_default(), "notify::gtk-theme-name", G_CALLBACK(changed), NULL);
	printf("waiting-change\n"); fflush(stdout);
	for (int k = 0; k < 100 && !told; k++) spin(1000);
	spin(500);
	show("after");
	printf(told ? "ok gtk.theme-follows-change\n" : "not ok gtk.theme-follows-change nothing told\n");
	printf("done %d failed\n", !told);
	return 0;
}
