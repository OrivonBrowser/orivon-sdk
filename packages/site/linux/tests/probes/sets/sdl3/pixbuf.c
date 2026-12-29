// Loading pictures many times must not make the list of formats again each time (every loader built in).
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <stdio.h>
static guint formats (void) { GSList *l = gdk_pixbuf_get_formats (); guint n = g_slist_length (l); g_slist_free (l); return n; }
int main (void) {
  GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, TRUE, 8, 4, 4); gdk_pixbuf_fill (p, 0xff0000ff);
  gchar *buf; gsize len; if (!gdk_pixbuf_save_to_buffer (p, &buf, &len, "png", NULL, NULL)) return 1;
  guint first = 0, last = 0;
  for (int i = 0; i < 50; i++) {
    GdkPixbufLoader *l = gdk_pixbuf_loader_new (); if (!gdk_pixbuf_loader_write (l, (guchar *) buf, len, NULL) || !gdk_pixbuf_loader_close (l, NULL)) return 2;
    g_object_unref (l); last = formats (); if (!i) first = last;
  }
  printf ("%s base.pixbuf-formats first=%u after50=%u\n", first && first == last ? "ok" : "not ok", first, last);
  return 0;
}
