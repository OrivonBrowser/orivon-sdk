#include <adwaita.h>
#include <stdio.h>
static void say (const char *s) { puts (s); fflush (stdout); }
static void act (AdwApplication *app)
{
  GtkWidget *w = adw_application_window_new (GTK_APPLICATION (app)), *tv = adw_toolbar_view_new (), *ov = adw_toast_overlay_new ();
  adw_toolbar_view_add_top_bar (ADW_TOOLBAR_VIEW (tv), adw_header_bar_new ());
  GtkWidget *page = adw_preferences_page_new (), *g = adw_preferences_group_new ();
  adw_preferences_group_set_title (ADW_PREFERENCES_GROUP (g), "Group");
  GtkWidget *sw = adw_switch_row_new (); adw_preferences_row_set_title (ADW_PREFERENCES_ROW (sw), "A switch");
  GtkWidget *ex = adw_expander_row_new (); adw_preferences_row_set_title (ADW_PREFERENCES_ROW (ex), "Expander");
  GtkWidget *en = adw_entry_row_new (); adw_preferences_row_set_title (ADW_PREFERENCES_ROW (en), "Entry");
  adw_preferences_group_add (ADW_PREFERENCES_GROUP (g), sw); adw_preferences_group_add (ADW_PREFERENCES_GROUP (g), ex); adw_preferences_group_add (ADW_PREFERENCES_GROUP (g), en);
  adw_preferences_page_add (ADW_PREFERENCES_PAGE (page), ADW_PREFERENCES_GROUP (g));
  adw_toast_overlay_set_child (ADW_TOAST_OVERLAY (ov), page);
  adw_toolbar_view_set_content (ADW_TOOLBAR_VIEW (tv), ov);
  adw_application_window_set_content (ADW_APPLICATION_WINDOW (w), tv);
  adw_toast_overlay_add_toast (ADW_TOAST_OVERLAY (ov), adw_toast_new ("A toast"));
  gtk_window_set_default_size (GTK_WINDOW (w), 600, 500);
  gtk_window_present (GTK_WINDOW (w));
  say (adw_style_manager_get_dark (adw_style_manager_get_default ()) ? "say dark" : "say light");
  say ("ok lib:libadwaita");
}
int main (int c, char **v)
{
  AdwApplication *a = adw_application_new ("test.orivon.adw", G_APPLICATION_NON_UNIQUE);
  g_signal_connect (a, "activate", G_CALLBACK (act), NULL);
  return g_application_run (G_APPLICATION (a), c, v);
}
