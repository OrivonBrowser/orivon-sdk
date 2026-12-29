// A GTK 3 program that opens a file, changes it, saves a copy and asks a question of its own. It says what it did on
// stderr, one line each. Keys: o open, c change the opened file, r replace it by rename, s save, d ask.
#include <gtk/gtk.h>
#include <string.h>

static GtkWindow *window;
static char *opened;

static void say (const char *what, const char *detail) { g_printerr ("chooser: %s %s\n", what, detail); }

static char *choose (GtkFileChooserAction action) {
  GtkFileChooserNative *dialog = gtk_file_chooser_native_new (action == GTK_FILE_CHOOSER_ACTION_OPEN ? "Open" : "Save", window, action, NULL, NULL);
  if (action == GTK_FILE_CHOOSER_ACTION_SAVE) gtk_file_chooser_set_current_name (GTK_FILE_CHOOSER (dialog), "out.txt");
  char *path = NULL;
  if (gtk_native_dialog_run (GTK_NATIVE_DIALOG (dialog)) == GTK_RESPONSE_ACCEPT) path = gtk_file_chooser_get_filename (GTK_FILE_CHOOSER (dialog));
  g_object_unref (dialog);
  return path;
}

// As GTK's editors save: GIO's replace, which writes in place where it may not make a file beside the old one.
static void write_to (const char *path, const char *text, const char *verb) {
  GError *error = NULL;
  GFile *file = g_file_new_for_path (path);
  gboolean done = g_file_replace_contents (file, text, strlen (text), NULL, FALSE, G_FILE_CREATE_NONE, NULL, NULL, &error);
  g_object_unref (file);
  if (done) say (verb, strrchr (path, '/') + 1);
  else { say ("failed", error->message); g_clear_error (&error); }
}

static void open_file (void) {
  char *path = choose (GTK_FILE_CHOOSER_ACTION_OPEN), *text = NULL;
  if (!path) { say ("cancelled", "open"); return; }
  if (g_file_get_contents (path, &text, NULL, NULL)) { g_free (opened); opened = g_strdup (path); say ("opened", strrchr (path, '/') + 1); say ("read", g_strchomp (text)); }
  else say ("failed", path);
  g_free (text); g_free (path);
}

// GLib's own helper writes a file beside the old one and renames it over.
static void replace (const char *path) {
  GError *error = NULL;
  if (g_file_set_contents (path, "replaced by the program\n", -1, &error)) say ("replaced", strrchr (path, '/') + 1);
  else { say ("failed", error->message); g_clear_error (&error); }
}

static void save_file (void) {
  char *path = choose (GTK_FILE_CHOOSER_ACTION_SAVE);
  if (!path) { say ("cancelled", "save"); return; }
  write_to (path, "saved by the program\n", "saved");
  g_free (path);
}

static void ask (void) {
  GtkWidget *dialog = gtk_message_dialog_new (window, GTK_DIALOG_MODAL, GTK_MESSAGE_QUESTION, GTK_BUTTONS_YES_NO, "Keep the changes?");
  say ("dialog", "shown");
  say ("answered", gtk_dialog_run (GTK_DIALOG (dialog)) == GTK_RESPONSE_YES ? "yes" : "no");
  gtk_widget_destroy (dialog);
}

static gboolean key (GtkWidget *widget, GdkEventKey *event, gpointer data) {
  switch (event->keyval) {
    case 'o': open_file (); break;
    case 'c': if (opened) write_to (opened, "changed by the program\n", "changed"); break;
    case 'r': if (opened) replace (opened); break;
    case 's': save_file (); break;
    case 'd': ask (); break;
    default: return FALSE;
  }
  return TRUE;
}

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  window = GTK_WINDOW (gtk_window_new (GTK_WINDOW_TOPLEVEL));
  gtk_window_set_default_size (window, 640, 400);
  gtk_container_add (GTK_CONTAINER (window), gtk_label_new ("o open, c change, s save, d ask"));
  g_signal_connect (window, "destroy", G_CALLBACK (gtk_main_quit), NULL);
  g_signal_connect (window, "key-press-event", G_CALLBACK (key), NULL);
  gtk_widget_show_all (GTK_WIDGET (window));
  say ("window", "shown");
  gtk_main ();
  return 0;
}
