// A GTK 3 program that carries its own, older, generated copy of xdg-shell, as wofi 1.4.1 does. Linked statically, GTK
// takes that copy for its own and ends with "Error reading events from display" when the compositor sends a newer
// event (xdg_toplevel.wm_capabilities). On Linux libgtk keeps its copy to itself. Build with gtk3-own-protocol.sh.
#include <gtk/gtk.h>

static gboolean done (gpointer unused) { puts("ok gtk3-own-protocol"); gtk_main_quit(); return G_SOURCE_REMOVE; }

int main (int argc, char **argv) {
  setvbuf(stdout, NULL, _IONBF, 0);
  gtk_init(&argc, &argv);
  GtkWidget *window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
  gtk_widget_show_all(window);
  g_timeout_add(3000, done, NULL);
  gtk_main();
  return 0;
}
