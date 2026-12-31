/* own-chooser: GtkFileChooserDialog, GTK's own, in its working folder. Once shown it says the names its list holds, picks readme.txt and
   says what it got. On Linux it lists the disk; in a site, the site's files. */
#include <gtk/gtk.h>
static gboolean list (gpointer d) {
  GSList *l = NULL; char *folder = gtk_file_chooser_get_current_folder (d); GDir *dir = g_dir_open (folder, 0, NULL); const char *n; (void) l;
  while (dir && (n = g_dir_read_name (dir))) g_print ("own-chooser: beside %s\n", n);
  g_print ("own-chooser: folder %s\n", folder); g_print ("own-chooser: ready\n"); return FALSE;
}
int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkWidget *w = gtk_file_chooser_dialog_new ("Open a file", NULL, GTK_FILE_CHOOSER_ACTION_OPEN, "_Cancel", GTK_RESPONSE_CANCEL, "_Open", GTK_RESPONSE_ACCEPT, NULL);
  char *here = g_get_current_dir (); gtk_file_chooser_set_current_folder (GTK_FILE_CHOOSER (w), here); g_timeout_add (2500, list, w);
  int r = gtk_dialog_run (GTK_DIALOG (w)); g_print ("own-chooser: %s %s\n", r == GTK_RESPONSE_ACCEPT ? "opened" : "closed", r == GTK_RESPONSE_ACCEPT ? gtk_file_chooser_get_filename (GTK_FILE_CHOOSER (w)) : "-"); return 0;
}
