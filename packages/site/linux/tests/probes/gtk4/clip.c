/* clip <file> <width> <height>: a clip of every kind on a node, drawn by the renderer, beside the same part of the whole. */
#include <gtk/gtk.h>
#include <stdio.h>
#include <stdlib.h>
static guint32 *draw (GskRenderer *r, GskRenderNode *n, const graphene_rect_t *v, int *W, int *H) {
  GdkTexture *t = gsk_renderer_render_texture (r, n, v);
  *W = gdk_texture_get_width (t), *H = gdk_texture_get_height (t);
  guint32 *px = g_malloc0 (*W * *H * 4); gdk_texture_download (t, (guchar *) px, *W * 4); g_object_unref (t);
  return px;
}
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); gtk_init ();
  GtkWidget *w = gtk_window_new (); gtk_widget_realize (w);
  GskRenderer *r = gtk_native_get_renderer (GTK_NATIVE (w));
  char *text; gsize len; g_file_get_contents (argv[1], &text, &len, NULL);
  GskRenderNode *node = gsk_render_node_deserialize (g_bytes_new (text, len), NULL, NULL);
  graphene_rect_t b; gsk_render_node_get_bounds (node, &b);
  int W, H, bad = 0, all = 0; guint32 *whole = draw (r, node, &b, &W, &H);
  printf ("# %s %dx%d\n", G_OBJECT_TYPE_NAME (r), W, H);
  srand (1);
  for (int i = 0; i < 200; i++) {
    int cw = 1 + rand () % W, ch = 1 + rand () % H, cx = rand () % (W - cw + 1), cy = rand () % (H - ch + 1), Cw, Ch, off = 0;
    graphene_rect_t c = GRAPHENE_RECT_INIT (b.origin.x + cx, b.origin.y + cy, cw, ch);
    GskRenderNode *n = gsk_clip_node_new (node, &c); guint32 *px = draw (r, n, &c, &Cw, &Ch);
    for (int y = 0; y < Ch; y++) for (int x = 0; x < Cw; x++) off += px[y * Cw + x] != whole[(y + cy) * W + x + cx];
    if (off) { if (bad++ < 12) printf ("clip %d %d %d %d: %d differ\n", cx, cy, cw, ch, off); }
    all++; g_free (px); gsk_render_node_unref (n);
  }
  printf ("%d of %d clips differ\nend\n", bad, all);
  return 0;
}
