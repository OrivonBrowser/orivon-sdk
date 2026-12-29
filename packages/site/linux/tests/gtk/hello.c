/* The smallest GTK window with a label, an entry and a button, for GTK 3 and GTK 4: what a start costs with nothing of a
   program's own on top. */
#include <gtk/gtk.h>

static void activate (GtkApplication *app, gpointer data) {
  GtkWidget *window = gtk_application_window_new (app), *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 8);
  GtkWidget *label = gtk_label_new ("Hello from GTK"), *entry = gtk_entry_new (), *button = gtk_button_new_with_label ("Quit");
  gtk_window_set_title (GTK_WINDOW (window), "hello");
  gtk_window_set_default_size (GTK_WINDOW (window), 320, 160);
  g_signal_connect_swapped (button, "clicked", G_CALLBACK (g_application_quit), app);
#if GTK_MAJOR_VERSION >= 4
  gtk_box_append (GTK_BOX (box), label);
  gtk_box_append (GTK_BOX (box), entry);
  gtk_box_append (GTK_BOX (box), button);
  gtk_window_set_child (GTK_WINDOW (window), box);
  gtk_window_present (GTK_WINDOW (window));
#else
  gtk_container_add (GTK_CONTAINER (box), label);
  gtk_container_add (GTK_CONTAINER (box), entry);
  gtk_container_add (GTK_CONTAINER (box), button);
  gtk_container_add (GTK_CONTAINER (window), box);
  gtk_widget_show_all (window);
#endif
}

int main (int argc, char **argv) {
  GtkApplication *app = gtk_application_new ("dev.orivon.Hello", G_APPLICATION_NON_UNIQUE);
  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);
  int status = g_application_run (G_APPLICATION (app), argc, argv);
  g_object_unref (app);
  return status;
}
