/* app-icon.c: an icon the program ships in share/icons/hicolor/32x32/apps is found by its name. */
#include <gtk/gtk.h>
#include <stdio.h>

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkIconTheme *t = gtk_icon_theme_get_default ();
  char **path; int n;
  gtk_icon_theme_get_search_path (t, &path, &n);
  for (int i = 0; i < n; i++) printf ("path %s %d\n", path[i], g_file_test (path[i], G_FILE_TEST_IS_DIR));
  printf ("env %s\n", g_getenv ("XDG_DATA_DIRS"));
  printf ("file %d\n", g_file_test ("/orivon/app/share/icons/hicolor/32x32/apps/gtk3-demo.png", G_FILE_TEST_EXISTS));
  GError *e = NULL;
  GdkPixbuf *p = gtk_icon_theme_load_icon (t, "gtk3-demo", 32, GTK_ICON_LOOKUP_GENERIC_FALLBACK, &e);
  printf ("%s app-icon %s\n", p ? "ok" : "not ok", p ? "found" : e ? e->message : "nothing");
  printf ("done\n");
  return 0;
}
