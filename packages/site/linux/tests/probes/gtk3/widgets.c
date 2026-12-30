/* widgets.c: every widget class GTK 3 registers. With no argument it lists them; with "make" it creates, shows, sizes,
 * draws and destroys each that can be made with no argument, and says one line a class. */
#include <gtk/gtk.h>
#include <string.h>

static int by_name (const void *a, const void *b) { return strcmp (g_type_name (*(const GType *) a), g_type_name (*(const GType *) b)); }

static void walk (GType type, GArray *all) {
  guint n, i;
  GType *children = g_type_children (type, &n);
  for (i = 0; i < n; i++) { g_array_append_val (all, children[i]); walk (children[i], all); }
  g_free (children);
}

static void pump (int ms) {
  gint64 end = g_get_monotonic_time () + ms * 1000;
  while (g_get_monotonic_time () < end) { while (gtk_events_pending ()) gtk_main_iteration (); g_usleep (2000); }
}

int main (int argc, char **argv) {
  GArray *all = g_array_new (FALSE, FALSE, sizeof (GType));
  gboolean make = argc > 1;
  guint i;
  if (make) gtk_init (&argc, &argv); else gtk_init_check (&argc, &argv);
  gtk_test_register_all_types ();
  walk (GTK_TYPE_WIDGET, all);
  walk (GTK_TYPE_NATIVE_DIALOG, all);
  g_array_sort (all, by_name);
  for (i = 0; i < all->len; i++) {
    GType type = g_array_index (all, GType, i);
    if (!make) { printf ("%s%s\n", g_type_name (type), G_TYPE_IS_ABSTRACT (type) ? " abstract" : ""); continue; }
    if (G_TYPE_IS_ABSTRACT (type)) continue;
    printf ("begin %s\n", g_type_name (type));
    fflush (stdout);
    if (g_type_is_a (type, GTK_TYPE_NATIVE_DIALOG)) {
      GtkFileChooserNative *d = gtk_file_chooser_native_new ("t", NULL, GTK_FILE_CHOOSER_ACTION_OPEN, NULL, NULL);
      printf ("ok %s native dialog made\n", g_type_name (type));
      g_object_unref (d);
      continue;
    }
    GtkWidget *w = g_object_new (type, NULL), *top;
    if (!w) { printf ("not ok %s not made\n", g_type_name (type)); continue; }
    if (GTK_IS_MENU (w)) { g_object_ref_sink (w); gtk_menu_shell_append (GTK_MENU_SHELL (w), gtk_menu_item_new_with_label ("item")); gtk_widget_show_all (w); gtk_menu_popup_at_pointer (GTK_MENU (w), NULL); top = w; }
    else if (GTK_IS_WINDOW (w)) { top = w; gtk_widget_show (w); }
    else {
      top = gtk_window_new (GTK_WINDOW_TOPLEVEL);
      if (GTK_IS_POPOVER (w)) { GtkWidget *b = gtk_button_new_with_label ("x"); gtk_container_add (GTK_CONTAINER (top), b); gtk_popover_set_relative_to (GTK_POPOVER (w), b); gtk_widget_show_all (top); gtk_popover_popup (GTK_POPOVER (w)); }
      else if (GTK_IS_MENU_ITEM (w)) { GtkWidget *bar = gtk_menu_bar_new (); gtk_menu_shell_append (GTK_MENU_SHELL (bar), w); gtk_container_add (GTK_CONTAINER (top), bar); }
      else if (g_type_is_a (type, GTK_TYPE_TOOL_ITEM)) { GtkWidget *bar = gtk_toolbar_new (); gtk_toolbar_insert (GTK_TOOLBAR (bar), GTK_TOOL_ITEM (w), 0); gtk_container_add (GTK_CONTAINER (top), bar); }
      else gtk_container_add (GTK_CONTAINER (top), w);
      gtk_widget_show_all (top);
    }
    pump (60);
    GtkAllocation a;
    gtk_widget_get_allocation (w, &a);
    cairo_surface_t *s = cairo_image_surface_create (CAIRO_FORMAT_ARGB32, a.width > 0 ? a.width : 1, a.height > 0 ? a.height : 1);
    cairo_t *cr = cairo_create (s);
    gtk_widget_draw (w, cr);
    cairo_destroy (cr);
    cairo_surface_destroy (s);
    printf ("ok %s mapped=%d size=%dx%d\n", g_type_name (type), gtk_widget_get_mapped (w), a.width, a.height);
    if (top != w) gtk_widget_destroy (top); else gtk_widget_destroy (w);
    pump (20);
  }
  if (make) printf ("done\n");
  return 0;
}
