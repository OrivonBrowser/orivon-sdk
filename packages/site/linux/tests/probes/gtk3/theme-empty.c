/* theme-empty.c: a theme with nothing in it, brought in the program's resources, takes the place of Adwaita: a button then has
 * no padding. GTK's own css/style test stands on it. Built with the output of `glib-compile-resources --generate-source
 * --c-name=res` on a gresource.xml that holds an empty gtk.css under /org/gtk/libgtk/theme/Empty. `test` as an argument
 * begins with gtk_test_init. */
#include <gtk/gtk.h>
#include <stdio.h>
static GtkBorder padding(void) {
  GtkWidget *w = gtk_button_new_with_label("x"), *top = gtk_window_new(GTK_WINDOW_TOPLEVEL);
  gtk_container_add(GTK_CONTAINER(top), w);
  GtkBorder b; gtk_style_context_get_padding(gtk_widget_get_style_context(w), 0, &b);
  gtk_widget_destroy(top);
  return b;
}
int main(int argc, char **argv) {
  if (argc > 1) gtk_test_init(&argc, &argv); else gtk_init(&argc, &argv);
  GtkBorder before = padding();
  g_object_set(gtk_settings_get_default(), "gtk-theme-name", "Empty", NULL);
  GtkBorder after = padding();
  printf("%s theme.adwaita padding %d %d\n", before.top > 0 && before.left > 0 ? "ok" : "not ok", before.top, before.left);
  printf("%s theme.empty padding %d %d\n", after.top == 0 && after.left == 0 ? "ok" : "not ok", after.top, after.left);
  puts("bye"); return 0;
}
