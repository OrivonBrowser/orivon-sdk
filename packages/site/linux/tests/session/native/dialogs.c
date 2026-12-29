// A GTK 3 program that asks the desktop for what a program asks it for: the person's font, a file to open, a place to
// save, a web address, a notification and no sleep.
#include <gtk/gtk.h>
#include <stdio.h>

static void choose(GtkFileChooserAction action, const char *title, const char *write) {
  GtkFileChooserNative *dialog = gtk_file_chooser_native_new(title, NULL, action, NULL, NULL);
  GtkFileChooser *chooser = GTK_FILE_CHOOSER(dialog);
  GtkFileFilter *filter = gtk_file_filter_new();
  gtk_file_filter_set_name(filter, "Text");
  gtk_file_filter_add_pattern(filter, "*.txt");
  gtk_file_chooser_add_filter(chooser, filter);
  if (write) gtk_file_chooser_set_current_name(chooser, "new.txt");
  int answer = gtk_native_dialog_run(GTK_NATIVE_DIALOG(dialog));
  char *path = answer == GTK_RESPONSE_ACCEPT ? gtk_file_chooser_get_filename(chooser) : NULL;
  printf("%s: answer %d\n", title, answer);
  if (path && write) printf("wrote %d\n", g_file_set_contents(path, write, -1, NULL));
  else if (path) {
    char *text = NULL;
    if (g_file_get_contents(path, &text, NULL, NULL)) printf("read %s\n", text);
    g_free(text);
  }
  g_free(path);
  g_object_unref(dialog);
}

static gboolean quit(gpointer app) { g_application_quit(app); return G_SOURCE_REMOVE; }

static void activate(GtkApplication *app) {
  char *font = NULL;
  g_object_get(gtk_settings_get_default(), "gtk-font-name", &font, NULL);
  printf("font %s\n", font);
  g_free(font);
  choose(GTK_FILE_CHOOSER_ACTION_OPEN, "Open", NULL);
  choose(GTK_FILE_CHOOSER_ACTION_SAVE, "Save", "written by the program");
  GError *error = NULL;
  gboolean opened = g_app_info_launch_default_for_uri("https://example.com/page", NULL, &error);
  printf("uri %d %s\n", opened, error ? error->message : "");
  GNotification *note = g_notification_new("Done");
  g_notification_set_body(note, "All of it");
  g_application_send_notification(G_APPLICATION(app), "done", note);
  guint cookie = gtk_application_inhibit(app, NULL, GTK_APPLICATION_INHIBIT_IDLE, "busy");
  printf("inhibit %d\n", cookie != 0);
  g_application_hold(G_APPLICATION(app));
  g_timeout_add(500, quit, app);
}

int main(int argc, char **argv) {
  setvbuf(stdout, NULL, _IOLBF, 0);
  GtkApplication *app = gtk_application_new("dev.orivon.dialogs", G_APPLICATION_DEFAULT_FLAGS);
  g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
  int status = g_application_run(G_APPLICATION(app), argc, argv);
  g_object_unref(app);
  return status;
}
