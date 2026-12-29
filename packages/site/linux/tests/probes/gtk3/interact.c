/* interact.c: one fullscreen window with widgets at fixed places; every answer to the pointer and the keys is printed.
 * The same steps run on Linux and in the tab, and the two logs are compared. */
#include <gtk/gtk.h>
#include <string.h>

#define SAY(...) do { printf (__VA_ARGS__); printf ("\n"); fflush (stdout); } while (0)

static GtkWidget *win, *fixed, *status;

static void clicked (GtkButton *b, gpointer name) { SAY ("clicked %s", (char *) name); }
static void combo_changed (GtkComboBoxText *c) { char *t = gtk_combo_box_text_get_active_text (c); SAY ("combo %s", t); g_free (t); }
static void entry_activate (GtkEntry *e) { SAY ("entry %s", gtk_entry_get_text (e)); }
static void menu_item (GtkMenuItem *i) { SAY ("menu %s", gtk_menu_item_get_label (i)); }
static void row_activated (GtkTreeView *v, GtkTreePath *p, GtkTreeViewColumn *c) { char *s = gtk_tree_path_to_string (p); SAY ("row-activated %s", s); g_free (s); }
static void sel_changed (GtkTreeSelection *s) { GtkTreeModel *m; GtkTreeIter it; if (gtk_tree_selection_get_selected (s, &m, &it)) { int n; gtk_tree_model_get (m, &it, 0, &n, -1); SAY ("selected %d", n); } }
static void spin_changed (GtkSpinButton *s) { SAY ("spin %d", gtk_spin_button_get_value_as_int (s)); }
static void scale_changed (GtkRange *r) { SAY ("scale %d", (int) (gtk_range_get_value (r) / 10) * 10); }
static void switched (GObject *s, GParamSpec *p) { SAY ("switch %d", gtk_switch_get_active (GTK_SWITCH (s))); }
static void checked (GtkToggleButton *b) { SAY ("check %d", gtk_toggle_button_get_active (b)); }
static gboolean tooltip (GtkWidget *w, int x, int y, gboolean kb, GtkTooltip *t) { static int said; if (!said++) SAY ("tooltip shown"); gtk_tooltip_set_text (t, "a tooltip"); return TRUE; }
static gboolean context (GtkWidget *w, GdkEventButton *e) {
  if (e->button != 3) return FALSE;
  GtkWidget *m = gtk_menu_new (), *i = gtk_menu_item_new_with_label ("context-item");
  g_signal_connect (i, "activate", G_CALLBACK (menu_item), NULL);
  gtk_menu_shell_append (GTK_MENU_SHELL (m), i); gtk_widget_show_all (m);
  gtk_menu_popup_at_pointer (GTK_MENU (m), (GdkEvent *) e);
  SAY ("context menu"); return TRUE;
}
static gboolean dbl (GtkWidget *w, GdkEventButton *e) {
  if (e->type == GDK_2BUTTON_PRESS) SAY ("double-click");
  if (e->type == GDK_3BUTTON_PRESS) SAY ("triple-click");
  return FALSE;
}
static gboolean scrolled (GtkWidget *w, GdkEventScroll *e) {
  double dx = 0, dy = 0; GdkScrollDirection d;
  if (gdk_event_get_scroll_deltas ((GdkEvent *) e, &dx, &dy)) SAY ("scroll smooth %d %d", (dx > 0) - (dx < 0), (dy > 0) - (dy < 0));
  else if (gdk_event_get_scroll_direction ((GdkEvent *) e, &d)) SAY ("scroll dir %d", d);
  return TRUE;
}
static gboolean key (GtkWidget *w, GdkEventKey *e) { if (e->keyval >= GDK_KEY_F1 && e->keyval <= GDK_KEY_F10) SAY ("key %s state=%d", gdk_keyval_name (e->keyval), e->state & 0x5); return FALSE; }
static const GtkTargetEntry target[] = { { "UTF8_STRING", 0, 0 } };
static void drag_get (GtkWidget *w, GdkDragContext *c, GtkSelectionData *d, guint info, guint t) { gtk_selection_data_set_text (d, "dragged", -1); SAY ("drag-data-get"); }
static void drag_recv (GtkWidget *w, GdkDragContext *c, int x, int y, GtkSelectionData *d, guint info, guint t) { guchar *s = gtk_selection_data_get_text (d); SAY ("drop %s", s ? (char *) s : "(null)"); g_free (s); }
static void link_uri (GtkLinkButton *b) { SAY ("link %s", gtk_link_button_get_uri (b)); }
static gboolean report_focus (gpointer p) { GtkWidget *f = gtk_window_get_focus (GTK_WINDOW (win)); SAY ("focus %s", f ? G_OBJECT_TYPE_NAME (f) : "none"); return G_SOURCE_REMOVE; }
static gboolean ready (gpointer p) { SAY ("ready %dx%d", gtk_widget_get_allocated_width (win), gtk_widget_get_allocated_height (win)); return G_SOURCE_REMOVE; }

static void put (GtkWidget *w, int x, int y, int cx, int cy) { gtk_widget_set_size_request (w, cx, cy); gtk_fixed_put (GTK_FIXED (fixed), w, x, y); }

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  win = gtk_window_new (GTK_WINDOW_TOPLEVEL);
  fixed = gtk_fixed_new (); gtk_container_add (GTK_CONTAINER (win), fixed);

  GtkWidget *bar = gtk_menu_bar_new (), *file = gtk_menu_item_new_with_label ("File"), *menu = gtk_menu_new (), *sub = gtk_menu_item_new_with_label ("More"), *submenu = gtk_menu_new ();
  GtkWidget *a = gtk_menu_item_new_with_label ("item-a"), *b = gtk_menu_item_new_with_label ("sub-b");
  g_signal_connect (a, "activate", G_CALLBACK (menu_item), NULL); g_signal_connect (b, "activate", G_CALLBACK (menu_item), NULL);
  gtk_menu_shell_append (GTK_MENU_SHELL (menu), a); gtk_menu_shell_append (GTK_MENU_SHELL (submenu), b);
  gtk_menu_item_set_submenu (GTK_MENU_ITEM (sub), submenu); gtk_menu_shell_append (GTK_MENU_SHELL (menu), sub);
  gtk_menu_item_set_submenu (GTK_MENU_ITEM (file), menu); gtk_menu_shell_append (GTK_MENU_SHELL (bar), file);
  put (bar, 0, 0, 800, 30);

  GtkWidget *combo = gtk_combo_box_text_new ();
  for (int i = 0; i < 5; i++) { char s[16]; g_snprintf (s, sizeof s, "choice%d", i); gtk_combo_box_text_append_text (GTK_COMBO_BOX_TEXT (combo), s); }
  gtk_combo_box_set_active (GTK_COMBO_BOX (combo), 0);
  g_signal_connect (combo, "changed", G_CALLBACK (combo_changed), NULL);
  put (combo, 10, 40, 150, 34);

  GtkWidget *entry = gtk_entry_new (); GtkEntryCompletion *comp = gtk_entry_completion_new (); GtkListStore *words = gtk_list_store_new (1, G_TYPE_STRING);
  const char *w[] = { "alpha", "alphabet", "beta", "gamma" };
  for (int i = 0; i < 4; i++) { GtkTreeIter it; gtk_list_store_append (words, &it); gtk_list_store_set (words, &it, 0, w[i], -1); }
  gtk_entry_completion_set_model (comp, GTK_TREE_MODEL (words)); gtk_entry_completion_set_text_column (comp, 0); gtk_entry_set_completion (GTK_ENTRY (entry), comp);
  g_signal_connect (entry, "activate", G_CALLBACK (entry_activate), NULL);
  put (entry, 180, 40, 200, 34);

  GtkWidget *btn = gtk_button_new_with_label ("Button");
  g_signal_connect (btn, "clicked", G_CALLBACK (clicked), "button");
  g_signal_connect (btn, "button-press-event", G_CALLBACK (context), NULL);
  g_signal_connect (btn, "button-press-event", G_CALLBACK (dbl), NULL);
  gtk_widget_set_has_tooltip (btn, TRUE); g_signal_connect (btn, "query-tooltip", G_CALLBACK (tooltip), NULL);
  put (btn, 400, 40, 100, 34);

  GtkWidget *pop_btn = gtk_menu_button_new (), *pop = gtk_popover_new (pop_btn), *inside = gtk_button_new_with_label ("inside-popover");
  g_signal_connect (inside, "clicked", G_CALLBACK (clicked), "popover-button");
  gtk_container_add (GTK_CONTAINER (pop), inside); gtk_widget_show (inside); gtk_menu_button_set_popover (GTK_MENU_BUTTON (pop_btn), pop);
  put (pop_btn, 520, 40, 80, 34);

  GtkWidget *spin = gtk_spin_button_new_with_range (0, 100, 1); g_signal_connect (spin, "value-changed", G_CALLBACK (spin_changed), NULL); put (spin, 620, 40, 150, 34);
  GtkWidget *sw = gtk_switch_new (); g_signal_connect (sw, "notify::active", G_CALLBACK (switched), NULL); put (sw, 10, 90, 60, 30);
  GtkWidget *chk = gtk_check_button_new_with_label ("check"); g_signal_connect (chk, "toggled", G_CALLBACK (checked), NULL); put (chk, 90, 90, 80, 30);
  GtkWidget *scale = gtk_scale_new_with_range (GTK_ORIENTATION_HORIZONTAL, 0, 100, 1); gtk_scale_set_draw_value (GTK_SCALE (scale), FALSE);
  g_signal_connect (scale, "value-changed", G_CALLBACK (scale_changed), NULL); put (scale, 180, 90, 200, 30);
  GtkWidget *link = gtk_link_button_new_with_label ("https://example.org/", "a link"); g_signal_connect (link, "clicked", G_CALLBACK (link_uri), NULL); put (link, 400, 90, 100, 30);
  GtkWidget *src = gtk_button_new_with_label ("drag me"), *dst = gtk_button_new_with_label ("drop here");
  gtk_drag_source_set (src, GDK_BUTTON1_MASK, target, 1, GDK_ACTION_COPY); g_signal_connect (src, "drag-data-get", G_CALLBACK (drag_get), NULL);
  gtk_drag_dest_set (dst, GTK_DEST_DEFAULT_ALL, target, 1, GDK_ACTION_COPY); g_signal_connect (dst, "drag-data-received", G_CALLBACK (drag_recv), NULL);
  put (src, 520, 90, 100, 30); put (dst, 660, 90, 110, 30);

  GtkListStore *rows = gtk_list_store_new (1, G_TYPE_INT);
  for (int i = 0; i < 10000; i++) { GtkTreeIter it; gtk_list_store_insert_with_values (rows, &it, -1, 0, i, -1); }
  GtkWidget *view = gtk_tree_view_new_with_model (GTK_TREE_MODEL (rows));
  gtk_tree_view_insert_column_with_attributes (GTK_TREE_VIEW (view), -1, "number", gtk_cell_renderer_text_new (), "text", 0, NULL);
  gtk_tree_view_set_enable_search (GTK_TREE_VIEW (view), TRUE); gtk_tree_view_set_search_column (GTK_TREE_VIEW (view), 0);
  g_signal_connect (view, "row-activated", G_CALLBACK (row_activated), NULL);
  g_signal_connect (gtk_tree_view_get_selection (GTK_TREE_VIEW (view)), "changed", G_CALLBACK (sel_changed), NULL);
  GtkWidget *sc = gtk_scrolled_window_new (NULL, NULL); gtk_container_add (GTK_CONTAINER (sc), view); put (sc, 10, 140, 250, 400);

  GtkWidget *area = gtk_event_box_new (), *lab = gtk_label_new ("scroll here"); gtk_container_add (GTK_CONTAINER (area), lab);
  gtk_widget_add_events (area, GDK_SCROLL_MASK | GDK_SMOOTH_SCROLL_MASK); g_signal_connect (area, "scroll-event", G_CALLBACK (scrolled), NULL); put (area, 280, 140, 150, 80);

  GtkWidget *text = gtk_text_view_new (), *tsc = gtk_scrolled_window_new (NULL, NULL); gtk_container_add (GTK_CONTAINER (tsc), text); put (tsc, 280, 240, 250, 140);
  GtkTextBuffer *buf = gtk_text_view_get_buffer (GTK_TEXT_VIEW (text)); GtkTextIter end; gtk_text_buffer_set_text (buf, "picture: ", -1); gtk_text_buffer_get_end_iter (buf, &end);
  GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, FALSE, 8, 40, 40); gdk_pixbuf_fill (p, 0x2288ccff); gtk_text_buffer_insert_pixbuf (buf, &end, p);

  g_signal_connect (win, "key-press-event", G_CALLBACK (key), NULL);
  g_signal_connect (win, "destroy", G_CALLBACK (gtk_main_quit), NULL);
  gtk_window_fullscreen (GTK_WINDOW (win));
  gtk_widget_show_all (win);
  g_timeout_add (1500, ready, NULL);
  gtk_main ();
  return 0;
}
