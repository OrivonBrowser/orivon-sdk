// An X11 window of GTK 3 that takes dropped files and text and says what it was given (dnd.sh).
#include <gtk/gtk.h>
#include <gdk/gdkx.h>
#include <stdio.h>

static void received (GtkWidget *w, GdkDragContext *c, gint x, gint y, GtkSelectionData *data, guint info, guint time) {
  gchar **uris = gtk_selection_data_get_uris(data);
  gchar *text = uris ? g_strjoinv(" ", uris) : (gchar *) gtk_selection_data_get_text(data);
  printf("got %d,%d %s\n", x, y, text ? text : "nothing");
  fflush(stdout);
  g_strfreev(uris);
}

int main (int argc, char **argv) {
  gtk_init(&argc, &argv);
  GtkWidget *window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
  gtk_window_set_title(GTK_WINDOW(window), argv[1]);
  gtk_drag_dest_set(window, GTK_DEST_DEFAULT_ALL, NULL, 0, GDK_ACTION_COPY);
  if (argc > 2) gtk_drag_dest_add_text_targets(window); else gtk_drag_dest_add_uri_targets(window);
  g_signal_connect(window, "drag-data-received", G_CALLBACK(received), NULL);
  gtk_widget_show(window);
  // The test has no compositor to name a surface, so the window says its own id.
  printf("window %lu\n", gdk_x11_window_get_xid(gtk_widget_get_window(window)));
  fflush(stdout);
  gtk_main();
  return 0;
}
