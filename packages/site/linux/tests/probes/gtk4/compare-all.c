/* GTK's compare-render cases, every node file and variant in one program: compare-all <dir> <list> [skip].
 * GSK_RENDERER chooses the renderer. Lines: "CMP <name> <variant> ok|not ok". The list is one node name a line. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define main compare_render_main
#include "compare-render.c"
#undef main

/* GTK's compare tool can hand textures over as dmabufs, which a page has none of. */
GdkTexture *udmabuf_texture_from_texture (GdkTexture *texture, GError **error);
GdkTexture *udmabuf_texture_from_texture (GdkTexture *texture, GError **error)
{
  g_set_error_literal (error, G_IO_ERROR, G_IO_ERROR_NOT_SUPPORTED, "no dmabuf");
  return NULL;
}

typedef struct { TestData data; int variant; } Case;

static void run_case (gconstpointer p)
{
  const Case *c = p;
  memset (test_enabled, 0, sizeof test_enabled);
  test_enabled[c->variant] = TRUE;
  printf ("BEGIN %s %s\n", c->data.node_file, test_setups[c->variant].name); fflush (stdout);
  run_node_test (&c->data);
  char *base = g_path_get_basename (c->data.node_file);
  printf ("CMP %s %s %s\n", base, test_setups[c->variant].name, g_test_failed () ? "not ok" : "ok"); fflush (stdout);
  g_free (base);
}

int main (int argc, char **argv)
{
  char *text, **names;
  int skip = argc > 3 ? atoi (argv[3]) : 0, n = 0;
  (g_test_init) (&argc, &argv, NULL);
  g_test_set_nonfatal_assertions ();
  gtk_init ();
  arg_output_dir = "/tmp";
  if (!g_file_get_contents (argv[2], &text, NULL, NULL)) return 2;
  names = g_strsplit (g_strstrip (text), "\n", -1);
  for (int i = 0; names[i]; i++)
    for (guint v = 0; v < G_N_ELEMENTS (test_setups); v++, n++)
      {
        if (n < skip) continue;
        Case *c = g_new0 (Case, 1);
        c->data.node_file = g_strdup_printf ("%s/%s.node", argv[1], names[i]);
        c->data.png_file = g_strdup_printf ("%s/%s.png", argv[1], names[i]);
        c->variant = v;
        g_test_add_data_func (g_strdup_printf ("/cmp/%d/%s/%s", n, names[i], test_setups[v].name), c, run_case);
      }
  int r = g_test_run ();
  printf ("CMPDONE %d\n", r); fflush (stdout);
  return r;
}
