/* stacking.c: a dialog shown before the window it belongs to (gtk3-demo --run does this): it is seen above that window,
 * whichever of the two is mapped first. Prints which of the two a click in the middle lands on. */
#include <gtk/gtk.h>
#include <stdio.h>

static gboolean pressed (GtkWidget *w, GdkEvent *e, gpointer name) { printf ("pressed %s\n", (char *) name); fflush (stdout); return TRUE; }
static GtkWidget *window (const char *name, int width, int height) {
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *area = gtk_event_box_new ();
  gtk_window_set_title (GTK_WINDOW (w), name);
  gtk_window_set_default_size (GTK_WINDOW (w), width, height);
  gtk_container_add (GTK_CONTAINER (area), gtk_label_new (name));
  gtk_container_add (GTK_CONTAINER (w), area);
  g_signal_connect (area, "button-press-event", G_CALLBACK (pressed), (gpointer) name);
  return w;
}
static gboolean show (gpointer w) { gtk_widget_show_all (w); return G_SOURCE_REMOVE; }

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkWidget *main_window = window ("main", 800, 600), *dialog = window ("dialog", 300, 200);
  gtk_window_set_transient_for (GTK_WINDOW (dialog), GTK_WINDOW (main_window));
  gtk_window_set_position (GTK_WINDOW (dialog), GTK_WIN_POS_CENTER);
  int delay = argc > 1 ? atoi (argv[1]) : 1500;
  gtk_widget_show_all (dialog);
  g_timeout_add (delay, show, main_window);
  gtk_main ();
  return 0;
}
