/* dialogs.c <name>: shows one of GTK's own dialogs over a window, and prints what it answers. */
#include <gtk/gtk.h>
#include <gtk/gtkunixprint.h>
#include <glib/gstdio.h>
#include <stdio.h>
#include <string.h>

static GtkWidget *win;
static const char *which;
static void response (GtkDialog *d, int r, gpointer n) { printf ("response %s %d\n", which, r); fflush (stdout); }
static void native_response (GtkNativeDialog *d, int r, gpointer n) { printf ("response %s %d\n", which, r); fflush (stdout); }

static gboolean open_it (gpointer data) {
  GtkWindow *w = GTK_WINDOW (win);
  GtkWidget *d = NULL;
  g_chdir ("/tmp");
  g_mkdir_with_parents ("/tmp/dlg/sub", 0755);
  g_file_set_contents ("/tmp/dlg/one.txt", "one\n", -1, NULL);
  g_file_set_contents ("/tmp/dlg/two.png", "x", -1, NULL);
  if (!strncmp (which, "file-", 5) && strcmp (which, "file-native")) {
    GtkFileChooserAction a = !strcmp (which, "file-save") ? GTK_FILE_CHOOSER_ACTION_SAVE : !strcmp (which, "file-folder") ? GTK_FILE_CHOOSER_ACTION_SELECT_FOLDER : GTK_FILE_CHOOSER_ACTION_OPEN;
    d = gtk_file_chooser_dialog_new (which, w, a, "_Cancel", GTK_RESPONSE_CANCEL, "_OK", GTK_RESPONSE_ACCEPT, NULL);
    gtk_file_chooser_set_current_folder (GTK_FILE_CHOOSER (d), "/tmp/dlg");
  } else if (!strcmp (which, "file-native")) {
    GtkFileChooserNative *n = gtk_file_chooser_native_new (which, w, GTK_FILE_CHOOSER_ACTION_OPEN, NULL, NULL);
    g_signal_connect (n, "response", G_CALLBACK (native_response), NULL);
    gtk_native_dialog_show (GTK_NATIVE_DIALOG (n));
    printf ("shown %s visible=%d\n", which, gtk_native_dialog_get_visible (GTK_NATIVE_DIALOG (n)));
    fflush (stdout);
    return G_SOURCE_REMOVE;
  } else if (!strcmp (which, "color")) d = gtk_color_chooser_dialog_new (which, w);
  else if (!strcmp (which, "font")) d = gtk_font_chooser_dialog_new (which, w);
  else if (!strcmp (which, "print")) d = gtk_print_unix_dialog_new (which, w);
  else if (!strcmp (which, "page-setup")) d = gtk_page_setup_unix_dialog_new (which, w);
  else if (!strcmp (which, "about")) {
    d = gtk_about_dialog_new ();
    g_object_set (d, "program-name", "Probe", "version", "1.0", "comments", "comments", "website", "https://example.org/", "license-type", GTK_LICENSE_MIT_X11, "logo-icon-name", "help-about", NULL);
  } else if (!strcmp (which, "app-chooser")) d = gtk_app_chooser_dialog_new_for_content_type (w, 0, "text/plain");
  else if (!strcmp (which, "recent")) {
    gtk_recent_manager_add_item (gtk_recent_manager_get_default (), "file:///tmp/dlg/one.txt");
    d = gtk_recent_chooser_dialog_new (which, w, "_Cancel", GTK_RESPONSE_CANCEL, NULL);
  } else if (!strcmp (which, "message")) d = gtk_message_dialog_new (w, 0, GTK_MESSAGE_QUESTION, GTK_BUTTONS_YES_NO, "a question with an icon?");
  else if (!strcmp (which, "emoji")) {
    GtkWidget *e = gtk_entry_new ();
    gtk_container_add (GTK_CONTAINER (win), e);
    gtk_widget_show (e);
    g_signal_emit_by_name (e, "insert-emoji");
    printf ("shown %s\n", which);
    fflush (stdout);
    return G_SOURCE_REMOVE;
  }
  g_signal_connect (d, "response", G_CALLBACK (response), NULL);
  gtk_window_set_transient_for (GTK_WINDOW (d), w);
  gtk_widget_show_all (d);
  printf ("shown %s\n", which);
  fflush (stdout);
  return G_SOURCE_REMOVE;
}

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  which = argc > 1 ? argv[1] : "color";
  win = gtk_window_new (GTK_WINDOW_TOPLEVEL);
  gtk_window_set_default_size (GTK_WINDOW (win), 800, 600);
  gtk_window_set_title (GTK_WINDOW (win), "dialogs");
  gtk_widget_show (win);
  g_timeout_add (1500, open_it, NULL);
  gtk_main ();
  return 0;
}
