/* A GTK 4 program that reads an SVG picture: the GTK sets carry librsvg, so it is read at the size it states. */
#include <gtk/gtk.h>
int main (void) {
  static const char svg[] = "<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><rect width='8' height='8' fill='red'/></svg>";
  GBytes *bytes = g_bytes_new_static (svg, sizeof svg - 1);
  GError *error = NULL;
  GdkTexture *t = gdk_texture_new_from_bytes (bytes, &error);
  if (t) g_print ("svg read %dx%d\n", gdk_texture_get_width (t), gdk_texture_get_height (t));
  else g_print ("svg refused: %s\n", error->message);
  g_print ("end\n");
  return 0;
}
