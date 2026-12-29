/* A GTK 4 GtkFileDialog save, not modal: a click on the button ends the program with SIGSEGV (memory access out of bounds, a
 * g_free in GTK's response callback) before the callback runs. `orivon-sdk init` and `build` here, open in Orivon, click. */
#include <gtk/gtk.h>
static void done (GObject *o, GAsyncResult *r, gpointer u) {
  GError *e = NULL; GFile *f = gtk_file_dialog_save_finish (GTK_FILE_DIALOG (o), r, &e);
  if (f) { char *p = g_file_get_path (f); g_print ("chosen %s\n", p); g_free (p); g_object_unref (f); }
  else { g_print ("no file: %s\n", e ? e->message : "?"); g_clear_error (&e); }
}
static void clicked (GtkButton *b, gpointer w) {
  GtkFileDialog *d = gtk_file_dialog_new ();
  gtk_file_dialog_set_modal (d, FALSE);
  gtk_file_dialog_set_title (d, "Select new file");
  gtk_file_dialog_set_initial_name (d, "NewModel.cfuJ");
  gtk_file_dialog_save (d, GTK_WINDOW (w), NULL, done, NULL);
}
static void activate (GtkApplication *a) {
  GtkWidget *w = gtk_application_window_new (a), *b = gtk_button_new_with_label ("new");
  g_signal_connect (b, "clicked", G_CALLBACK (clicked), w);
  gtk_window_set_child (GTK_WINDOW (w), b); gtk_window_set_default_size (GTK_WINDOW (w), 800, 600); gtk_window_present (GTK_WINDOW (w));
}
int main (int c, char **v) { GtkApplication *a = gtk_application_new ("dev.probe.save", G_APPLICATION_NON_UNIQUE); g_signal_connect (a, "activate", G_CALLBACK (activate), NULL); return g_application_run (G_APPLICATION (a), c, v); }
