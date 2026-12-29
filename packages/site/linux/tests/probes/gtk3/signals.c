/* signals.c: GtkBuilder finds a handler by its name in the program itself (gtk_builder_connect_signals), as glade files
 * are used; also gmodule's look-up of the program. One line a check. */
#include <gtk/gtk.h>
#include <gmodule.h>

static int clicked;
G_MODULE_EXPORT void on_probe_clicked (GtkButton *b, gpointer data) { clicked++; }

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkBuilder *builder = gtk_builder_new_from_string (
    "<interface><object class='GtkButton' id='b'><signal name='clicked' handler='on_probe_clicked'/></object></interface>", -1);
  gtk_builder_connect_signals (builder, NULL);
  gtk_button_clicked (GTK_BUTTON (gtk_builder_get_object (builder, "b")));
  printf ("%s builder-autoconnect clicked=%d\n", clicked == 1 ? "ok" : "not ok", clicked);
  GModule *self = g_module_open (NULL, 0);
  gpointer found = NULL;
  gboolean got = self && g_module_symbol (self, "on_probe_clicked", &found);
  printf ("%s gmodule-self-symbol module=%d found=%d %s\n", got && found ? "ok" : "not ok", self != NULL, got, got ? "" : g_module_error ());
  printf ("done\n");
  return 0;
}
