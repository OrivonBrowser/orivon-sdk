/* node <file>...: each render node file drawn by the window's renderer (GSK_RENDERER) into a texture; its pixels as text. */
#include <gtk/gtk.h>
#include <stdio.h>
static void bad (const GskParseLocation *a, const GskParseLocation *b, const GError *e, gpointer d) { printf ("parse %s\n", e->message); }
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  gtk_init ();
  GtkWidget *w = gtk_window_new (); gtk_widget_realize (w);
  GskRenderer *r = gtk_native_get_renderer (GTK_NATIVE (w));
  printf ("# %s\n", G_OBJECT_TYPE_NAME (r));
  for (int i = 1; i < argc; i++) {
    char *text; gsize n;
    if (!g_file_get_contents (argv[i], &text, &n, NULL)) { printf ("no file %s\n", argv[i]); continue; }
    GskRenderNode *node = gsk_render_node_deserialize (g_bytes_new (text, n), bad, NULL);
    GdkTexture *t = gsk_renderer_render_texture (r, node, NULL);
    int W = gdk_texture_get_width (t), H = gdk_texture_get_height (t);
    guint32 *px = g_malloc0 (W * H * 4); gdk_texture_download (t, (guchar *) px, W * 4);
    char *base = g_path_get_basename (argv[i]);
    printf ("NODE %s %dx%d\n", base, W, H);
    for (int y = 0; y < H && y < 64; y++) { for (int x = 0; x < W && x < 64; x++) printf ("%08x", px[y * W + x]); printf ("\n"); }
  }
  printf ("end\n");
  return 0;
}
