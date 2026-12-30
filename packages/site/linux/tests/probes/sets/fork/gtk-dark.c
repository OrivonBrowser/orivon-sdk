/* A GTK 3 or GTK 4 program that reads an SVG picture and says which appearance it has: built once against each set. It
 * prints the theme, whether dark is asked, and the colour of the window's text, again each time they change. */
#include <gtk/gtk.h>
static const char svg[] = "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><circle cx='32' cy='32' r='30' fill='#e01b24'/></svg>";
static GtkWidget *window, *label;
static gboolean tell (gpointer unused) {
  static char last[256]; char now[256]; char *theme = NULL; gboolean dark = FALSE; GdkRGBA c;
  g_object_get (gtk_settings_get_default (), "gtk-theme-name", &theme, "gtk-application-prefer-dark-theme", &dark, NULL);
#if GTK_MAJOR_VERSION == 4
  gtk_widget_get_color (label, &c);
#else
  gtk_style_context_get_color (gtk_widget_get_style_context (label), GTK_STATE_FLAG_NORMAL, &c);
#endif
  g_snprintf (now, sizeof now, "state theme=%s dark=%d text=%d", theme, dark, (int) (c.red * 255 + .5));
  if (strcmp (now, last)) { strcpy (last, now); g_print ("%s\n", now); }
  g_free (theme);
  return G_SOURCE_CONTINUE;
}
int main (void) {
  GError *error = NULL;
  GInputStream *in = g_memory_input_stream_new_from_data (svg, sizeof svg - 1, NULL);
  GdkPixbuf *pix = gdk_pixbuf_new_from_stream (in, NULL, &error);
  if (pix) g_print ("svg read %dx%d\n", gdk_pixbuf_get_width (pix), gdk_pixbuf_get_height (pix));
  else g_print ("svg refused: %s\n", error->message);
#if GTK_MAJOR_VERSION == 4
  gtk_init ();
  window = gtk_window_new ();
  GtkWidget *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 8), *picture = gtk_image_new_from_pixbuf (pix);
  gtk_image_set_pixel_size (GTK_IMAGE (picture), 64);
  label = gtk_label_new ("A label, an SVG and a button");
  gtk_box_append (GTK_BOX (box), label);
  gtk_box_append (GTK_BOX (box), picture);
  gtk_box_append (GTK_BOX (box), gtk_button_new_with_label ("Button"));
  gtk_window_set_child (GTK_WINDOW (window), box);
  gtk_window_present (GTK_WINDOW (window));
#else
  gtk_init (NULL, NULL);
  window = gtk_window_new (GTK_WINDOW_TOPLEVEL);
  GtkWidget *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 8);
  label = gtk_label_new ("A label, an SVG and a button");
  gtk_container_add (GTK_CONTAINER (box), label);
  gtk_container_add (GTK_CONTAINER (box), gtk_image_new_from_pixbuf (pix));
  gtk_container_add (GTK_CONTAINER (box), gtk_button_new_with_label ("Button"));
  gtk_container_add (GTK_CONTAINER (window), box);
  gtk_widget_show_all (window);
#endif
  g_print ("shown\n");
  g_timeout_add (500, tell, NULL);
  for (;;) g_main_context_iteration (NULL, TRUE);
}
