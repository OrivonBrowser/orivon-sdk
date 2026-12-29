/* pixbuf-formats.c: the list of image formats is made once, however often it is asked for and however many pictures are
 * loaded: each format stands in it one time. */
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <stdio.h>
#include <string.h>

static int count (int *twice) {
  GSList *list = gdk_pixbuf_get_formats (), *l, *m;
  int n = 0;
  *twice = 0;
  for (l = list; l; l = l->next, n++)
    for (m = l->next; m; m = m->next)
      if (!strcmp (gdk_pixbuf_format_get_name (l->data), gdk_pixbuf_format_get_name (m->data))) (*twice)++;
  g_slist_free (list);
  return n;
}

int main (void) {
  int twice, first = count (&twice);
  GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, TRUE, 8, 4, 4);
  gdk_pixbuf_fill (p, 0);
  /* In memory: a program with no file permission has no file to load from. */
  gchar *data = NULL; gsize size = 0; int loaded = 0;
  gdk_pixbuf_save_to_buffer (p, &data, &size, "png", NULL, NULL);
  for (int i = 0; i < 50; i++) {
    GdkPixbufLoader *l = gdk_pixbuf_loader_new ();
    if (gdk_pixbuf_loader_write (l, (const guchar *) data, size, NULL) && gdk_pixbuf_loader_close (l, NULL) && gdk_pixbuf_loader_get_pixbuf (l)) loaded++;
    g_object_unref (l);
  }
  int twice2, last = count (&twice2);
  printf ("%s pixbuf-formats-once first=%d after50=%d twice=%d loaded=%d\n", twice == 0 && twice2 == 0 && first == last && loaded == 50 ? "ok" : "not ok", first, last, twice2, loaded);
  printf ("done\n");
  return 0;
}
