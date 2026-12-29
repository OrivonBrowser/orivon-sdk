/* gdk-pixbuf's built-in loaders: a picture saved in each format and loaded again gives the same pixels as on Linux. */
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <stdio.h>

int main (void)
{
  GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, FALSE, 8, 40, 30);
  guchar *px = gdk_pixbuf_get_pixels (p);
  for (int y = 0; y < 30; y++)
    for (int x = 0; x < 40; x++) {
      guchar *q = px + y * gdk_pixbuf_get_rowstride (p) + x * 3;
      q[0] = x * 6; q[1] = y * 8; q[2] = (x + y) * 3;
    }
  const char *types[] = { "png", "jpeg", "tiff", "bmp", "ico", NULL };
  for (int i = 0; types[i]; i++) {
    gchar *data = NULL; gsize size = 0; GError *err = NULL;
    gboolean ok = g_str_equal (types[i], "ico") ? gdk_pixbuf_save_to_buffer (p, &data, &size, "ico", &err, "depth", "24", NULL)
                                                : gdk_pixbuf_save_to_buffer (p, &data, &size, types[i], &err, NULL);
    if (!ok) { printf ("%s: not saved: %s\n", types[i], err->message); g_clear_error (&err); continue; }
    GdkPixbufLoader *l = gdk_pixbuf_loader_new ();
    if (!gdk_pixbuf_loader_write (l, (const guchar *) data, size, &err) || !gdk_pixbuf_loader_close (l, &err)) { printf ("%s: not loaded: %s\n", types[i], err->message); return 1; }
    GdkPixbuf *r = gdk_pixbuf_loader_get_pixbuf (l);
    gchar *sum = g_compute_checksum_for_data (G_CHECKSUM_SHA256, gdk_pixbuf_get_pixels (r), gdk_pixbuf_get_byte_length (r));
    printf ("%s: %dx%d %.16s\n", types[i], gdk_pixbuf_get_width (r), gdk_pixbuf_get_height (r), sum);
    g_free (sum); g_free (data); g_object_unref (l);
  }
  g_object_unref (p);
  return 0;
}
