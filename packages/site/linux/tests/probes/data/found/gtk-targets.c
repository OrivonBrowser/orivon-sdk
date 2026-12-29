/* The picture types GTK offers for a copied picture. A desktop offers each once. */
#include <gtk/gtk.h>

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkTargetList *list = gtk_target_list_new (NULL, 0);
  gtk_target_list_add_image_targets (list, 0, TRUE);
  gint n = 0;
  GtkTargetEntry *t = gtk_target_table_new_from_list (list, &n);
  for (int i = 0; i < n; i++) g_print ("target %s\n", t[i].target);
  g_print ("targets %d\n", n);
  return 0;
}
