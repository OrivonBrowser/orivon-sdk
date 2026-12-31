/* dialog-order.c: a modal dialog presented in the same moment as its parent window lies above it, as on a desktop.
 * The dialog is blue, the parent red: blue must be seen in the middle of the screen. */
#include <gtk/gtk.h>

static void paint (GtkWidget *w, const char *name) {
  gtk_widget_set_name (w, name);
}

static void activate (GtkApplication *app, gpointer data) {
  GtkCssProvider *css = gtk_css_provider_new ();
  gtk_css_provider_load_from_data (css, "window#parent { background: #c00000; } window#dialog { background: #0000c0; }", -1);
  gtk_style_context_add_provider_for_display (gdk_display_get_default (), GTK_STYLE_PROVIDER (css), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);
  GtkWidget *win = gtk_application_window_new (app), *dialog = gtk_window_new ();
  paint (win, "parent");
  paint (dialog, "dialog");
  gtk_window_set_default_size (GTK_WINDOW (win), 500, 350);
  gtk_window_set_default_size (GTK_WINDOW (dialog), 200, 120);
  gtk_window_set_transient_for (GTK_WINDOW (dialog), GTK_WINDOW (win));
  gtk_window_set_modal (GTK_WINDOW (dialog), TRUE);
  gtk_window_present (GTK_WINDOW (win));
  gtk_window_present (GTK_WINDOW (dialog));
  g_print ("presented\n");
}

int main (int argc, char **argv) {
  GtkApplication *app = gtk_application_new ("org.example.DialogOrder", G_APPLICATION_NON_UNIQUE);
  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);
  return g_application_run (G_APPLICATION (app), argc, argv);
}
