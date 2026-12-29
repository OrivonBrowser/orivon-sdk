/* A program's own SVG, as a developer loads it: by gdk-pixbuf, as a resource-like file for a picture widget, and as a large
 * icon. Built for GTK 4 or GTK 3; prints "ok <id>" or "not ok <id> <what was seen>". */
#include <gtk/gtk.h>
#include <stdio.h>

static const char svg[] = "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='48'>"
  "<rect width='64' height='48' fill='#ff0000'/><circle cx='32' cy='24' r='16' fill='#0000ff'/></svg>";

static void check (const char *id, int ok, const char *seen) { printf ("%s %s%s%s\n", ok ? "ok" : "not ok", id, ok ? "" : " ", ok ? "" : seen); fflush (stdout); }

static void pixbuf (const char *id, GdkPixbuf *p, GError *e, int w, int h)
{
  char seen[200] = "no picture";
  if (e) snprintf (seen, sizeof seen, "%s", e->message);
  int ok = 0;
  if (p) {
    const guchar *at = gdk_pixbuf_get_pixels (p) + (h / 2) * gdk_pixbuf_get_rowstride (p) + (w / 2) * gdk_pixbuf_get_n_channels (p);
    ok = gdk_pixbuf_get_width (p) == w && gdk_pixbuf_get_height (p) == h && at[0] == 0 && at[2] == 255;
    snprintf (seen, sizeof seen, "%dx%d centre %d,%d,%d", gdk_pixbuf_get_width (p), gdk_pixbuf_get_height (p), at[0], at[1], at[2]);
  }
  check (id, ok, seen);
}

int main (void)
{
  GError *e = NULL;
#if GTK_MAJOR_VERSION == 4
  gtk_init ();
#else
  gtk_init (0, 0);
#endif
  g_file_set_contents ("/tmp/own.svg", svg, -1, NULL);
  GdkPixbuf *p = gdk_pixbuf_new_from_file ("/tmp/own.svg", &e);
  pixbuf ("svg:pixbuf-file", p, e, 64, 48); g_clear_error (&e); g_clear_object (&p);
  p = gdk_pixbuf_new_from_file_at_size ("/tmp/own.svg", 256, 192, &e);
  pixbuf ("svg:pixbuf-at-size", p, e, 256, 192); g_clear_error (&e); g_clear_object (&p);
  GInputStream *in = g_memory_input_stream_new_from_data (svg, -1, NULL);
  p = gdk_pixbuf_new_from_stream (in, NULL, &e);
  pixbuf ("svg:pixbuf-stream", p, e, 64, 48); g_clear_error (&e); g_clear_object (&p); g_object_unref (in);
#if GTK_MAJOR_VERSION == 4
  GBytes *bytes = g_bytes_new_static (svg, sizeof svg - 1);
  GdkTexture *t = gdk_texture_new_from_bytes (bytes, &e);
  char seen[200] = "no texture";
  if (e) snprintf (seen, sizeof seen, "%s", e->message);
  if (t) snprintf (seen, sizeof seen, "%dx%d", gdk_texture_get_width (t), gdk_texture_get_height (t));
  check ("svg:texture-from-bytes", t && gdk_texture_get_width (t) == 64, seen);
#endif
  return 0;
}
