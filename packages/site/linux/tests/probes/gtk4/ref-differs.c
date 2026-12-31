/* ref-differs <a.ui> <b.ui> <css>: each window presented and drawn at its first frame, as GTK's reftests do, three times over: the pixels that differ. */
#include <gtk/gtk.h>
#include <stdio.h>
static GdkTexture *got; static gboolean active; static int late;
static void drawn (GdkPaintable *p, gpointer w) {
  if (got) return;
  GtkSnapshot *s = gtk_snapshot_new (); int W = gdk_paintable_get_intrinsic_width (p), H = gdk_paintable_get_intrinsic_height (p);
  gdk_paintable_snapshot (p, s, W, H); GskRenderNode *n = gtk_snapshot_free_to_node (s);
  if (!n) return;
  if (late && !gtk_window_is_active (w)) return;
  active = gtk_window_is_active (w);
  got = gsk_renderer_render_texture (gtk_native_get_renderer (GTK_NATIVE (w)), n, &GRAPHENE_RECT_INIT (0, 0, W, H));
}
static guint32 *shot (const char *ui, int *W, int *H) {
  GtkBuilder *b = gtk_builder_new_from_file (ui); GtkWidget *w = NULL;
  for (GSList *l = gtk_builder_get_objects (b); l; l = l->next) if (GTK_IS_WINDOW (l->data)) w = l->data;
  gtk_window_present (GTK_WINDOW (w)); got = NULL;
  GdkPaintable *p = gtk_widget_paintable_new (w); g_signal_connect (p, "invalidate-contents", G_CALLBACK (drawn), w);
  for (gint64 end = g_get_monotonic_time () + 5000000; !got && g_get_monotonic_time () < end;) g_main_context_iteration (NULL, FALSE);
  if (!got) { printf ("nothing drawn\n"); *W = *H = 0; return NULL; }
  *W = gdk_texture_get_width (got), *H = gdk_texture_get_height (got);
  guint32 *px = g_malloc (*W * *H * 4); gdk_texture_download (got, (guchar *) px, *W * 4);
  g_object_unref (p); gtk_window_destroy (GTK_WINDOW (w)); while (g_main_context_iteration (NULL, FALSE)) ;
  return px;
}
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); gtk_init ();
  GtkWidget *rw = gtk_window_new (); gtk_widget_realize (rw); printf ("# %s gtk %d.%d.%d\n", G_OBJECT_TYPE_NAME (gtk_native_get_renderer (GTK_NATIVE (rw))), gtk_get_major_version (), gtk_get_minor_version (), gtk_get_micro_version ()); GtkCssProvider *c = gtk_css_provider_new (); gtk_css_provider_load_from_path (c, argv[3]);
  gtk_style_context_add_provider_for_display (gdk_display_get_default (), GTK_STYLE_PROVIDER (c), 900);
  for (late = 0; late < 1; late++) for (int i = 0; i < 3; i++) {
    int W, H, W2, H2, off = 0, most = 0; guint32 *a = shot (argv[1], &W, &H); int one = active; guint32 *b = shot (argv[2], &W2, &H2);
    if (!a || !b) continue;
    for (int k = 0; k < W * H; k++) if (a[k] != b[k]) { off++; if (i == 0 && !late) printf ("%d,%d %08x %08x\n", k % W, k / W, a[k], b[k]); for (int s = 0; s < 32; s += 8) { int d = abs ((int) (a[k] >> s & 255) - (int) (b[k] >> s & 255)); most = MAX (most, d); } }
    printf ("%s active %d %d: %d of %d differ, at most %d\n", late ? "when active" : "first frame", one, active, off, W * H, most);
  }
  printf ("end\n"); return 0;
}
