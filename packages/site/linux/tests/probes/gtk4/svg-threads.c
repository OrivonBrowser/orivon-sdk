/* SVG read on eight threads at once, as GTK loads icons: librsvg's locks are contended and must wait. GTK 4 or GTK 3; prints
 * "ok svg:threads" or "not ok svg:threads <what was seen>", or ends by abort where a lock cannot wait. */
#include <gtk/gtk.h>
#include <stdio.h>
#include <string.h>

static gpointer load (gpointer number)
{
  int failed = 0;
  for (int i = 0; i < 200; i++) {
    char *svg = g_strdup_printf ("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><g id='own-%d-%d' class='kind-%d'>"
      "<rect width='16' height='16' fill='#ff0000' data-name-%d='x'/></g></svg>", GPOINTER_TO_INT (number), i, i, i);
    GInputStream *in = g_memory_input_stream_new_from_data (svg, strlen (svg), NULL);
    GdkPixbuf *p = gdk_pixbuf_new_from_stream (in, NULL, NULL);
    if (p) g_object_unref (p); else failed++;
    g_object_unref (in); g_free (svg);
  }
  return GINT_TO_POINTER (failed);
}

int main (void)
{
  GThread *t[8]; int failed = 0;
  for (int i = 0; i < 8; i++) t[i] = g_thread_new ("svg", load, GINT_TO_POINTER (i));
  for (int i = 0; i < 8; i++) failed += GPOINTER_TO_INT (g_thread_join (t[i]));
  if (failed) printf ("not ok svg:threads %d pictures not read\n", failed); else printf ("ok svg:threads\n");
  return 0;
}
