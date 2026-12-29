#include <gtksourceview/gtksource.h>
#include <stdio.h>
int main (void)
{
  gtk_init (); gtk_source_init ();
  GtkSourceLanguageManager *lm = gtk_source_language_manager_get_default ();
  GtkSourceLanguage *c = gtk_source_language_manager_get_language (lm, "c");
  const char * const *ids = gtk_source_language_manager_get_language_ids (lm);
  printf ("say languages %u c=%s\n", ids ? g_strv_length ((char **) ids) : 0, c ? "yes" : "no");
  GtkSourceBuffer *b = gtk_source_buffer_new_with_language (c);
  gtk_source_buffer_set_style_scheme (b, gtk_source_style_scheme_manager_get_scheme (gtk_source_style_scheme_manager_get_default (), "Adwaita"));
  gtk_text_buffer_set_text (GTK_TEXT_BUFFER (b), "#include <stdio.h>\n/* comment */\nint main (void)\n{\n  return printf (\"text %d\\n\", 42);\n}\n", -1);
  GtkWidget *view = gtk_source_view_new_with_buffer (b), *w = gtk_window_new ();
  gtk_source_view_set_show_line_numbers (GTK_SOURCE_VIEW (view), TRUE);
  gtk_source_view_set_highlight_current_line (GTK_SOURCE_VIEW (view), TRUE);
  gtk_window_set_child (GTK_WINDOW (w), view);
  gtk_window_set_default_size (GTK_WINDOW (w), 600, 300);
  gtk_window_present (GTK_WINDOW (w));
  puts (c ? "ok lib:gtksourceview5" : "not ok lib:gtksourceview5 no language files"); fflush (stdout);
  while (g_list_model_get_n_items (gtk_window_get_toplevels ()) > 0) g_main_context_iteration (NULL, TRUE);
  return 0;
}
