/* librsvg: a small drawing with shapes, a gradient and text-free paths renders to the same pixels as on Linux. */
#include <librsvg/rsvg.h>
#include <stdio.h>
#include <string.h>

int main (void)
{
  const char *svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><defs><linearGradient id='g'><stop offset='0' stop-color='#3584e4'/>"
    "<stop offset='1' stop-color='#e01b24'/></linearGradient></defs><rect width='64' height='64' fill='url(#g)'/>"
    "<circle cx='32' cy='32' r='20' fill='#fff' fill-opacity='0.5'/><path d='M8 56 L32 8 L56 56 Z' stroke='black' stroke-width='3' fill='none'/></svg>";
  GError *err = NULL;
  RsvgHandle *h = rsvg_handle_new_from_data ((const guint8 *) svg, strlen (svg), &err);
  if (!h) { printf ("not read: %s\n", err->message); return 1; }
  cairo_surface_t *s = cairo_image_surface_create (CAIRO_FORMAT_ARGB32, 64, 64);
  cairo_t *c = cairo_create (s);
  RsvgRectangle area = { 0, 0, 64, 64 };
  if (!rsvg_handle_render_document (h, c, &area, &err)) { printf ("not drawn: %s\n", err->message); return 1; }
  cairo_surface_flush (s);
  gchar *sum = g_compute_checksum_for_data (G_CHECKSUM_SHA256, cairo_image_surface_get_data (s), 64 * cairo_image_surface_get_stride (s));
  printf ("drawn 64x64 %.16s\n", sum);
  return 0;
}
