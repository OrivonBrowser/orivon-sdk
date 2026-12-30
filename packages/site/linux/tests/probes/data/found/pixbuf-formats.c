/* The picture formats gdk-pixbuf lists, one line each. A desktop lists each format once. */
#include <gdk-pixbuf/gdk-pixbuf.h>

int main (void) {
  GSList *list = gdk_pixbuf_get_formats ();
  for (GSList *l = list; l; l = l->next) { char *n = gdk_pixbuf_format_get_name (l->data); g_print ("format %s writable %d\n", n, gdk_pixbuf_format_is_writable (l->data)); g_free (n); }
  g_print ("formats %u\n", g_slist_length (list));
  return 0;
}
