/* One program for the input and platform claims of GTK 4: probe <case>. It prints "ok <claim> ..." or "not ok <claim> ...",
 * and "say ..." lines with what it saw. The same source is built for Linux, where Weston is the judge. */
#include <gtk/gtk.h>
#include <stdio.h>
#include <string.h>

static GtkWidget *win, *box, *entry;
static const char *mode;

static void say (const char *fmt, ...) G_GNUC_PRINTF (1, 2);
static void say (const char *fmt, ...)
{
  va_list a; va_start (a, fmt); vprintf (fmt, a); va_end (a); putchar ('\n'); fflush (stdout);
}
static gboolean eq (const char *a) { return strcmp (mode, a) == 0; }

/* clipboard */
static void got_text (GObject *o, GAsyncResult *r, gpointer d)
{
  char *t = gdk_clipboard_read_text_finish (GDK_CLIPBOARD (o), r, NULL);
  say ("say clipboard-text read '%s'", t ? t : "(none)");
  if (d) say ("%s input:clip-text", g_strcmp0 (t, d) == 0 ? "ok" : "not ok");
  g_free (t);
}
static void got_image (GObject *o, GAsyncResult *r, gpointer d)
{
  GError *e = NULL;
  GdkTexture *t = gdk_clipboard_read_texture_finish (GDK_CLIPBOARD (o), r, &e);
  if (t) say ("ok input:clip-image %dx%d", gdk_texture_get_width (t), gdk_texture_get_height (t));
  else say ("not ok input:clip-image %s", e ? e->message : "nothing");
}
static GdkTexture *checker (int w, int h)
{
  guchar *p = g_malloc (w * h * 4);
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++)
      { guchar *q = p + (y * w + x) * 4; q[0] = (x / 8 + y / 8) % 2 ? 255 : 0; q[1] = x * 255 / w; q[2] = y * 255 / h; q[3] = 255; }
  GBytes *b = g_bytes_new_take (p, w * h * 4);
  GdkTexture *t = gdk_memory_texture_new (w, h, GDK_MEMORY_R8G8B8A8, b, w * 4);
  g_bytes_unref (b);
  return t;
}
static void clip_read (void) { gdk_clipboard_read_text_async (gtk_widget_get_clipboard (win), NULL, got_text, NULL); }

/* dialogs */
static void opened (GObject *o, GAsyncResult *r, gpointer d)
{
  GError *e = NULL;
  GFile *f = gtk_file_dialog_open_finish (GTK_FILE_DIALOG (o), r, &e);
  if (f) { char *c = NULL; gsize n = 0; g_file_load_contents (f, NULL, &c, &n, NULL, NULL); say ("ok input:filedialog opened %s %u bytes", g_file_peek_path (f), (unsigned) n); }
  else say ("say input:filedialog open: %s", e->message);
}
static void saved (GObject *o, GAsyncResult *r, gpointer d)
{
  GError *e = NULL;
  GFile *f = gtk_file_dialog_save_finish (GTK_FILE_DIALOG (o), r, &e);
  if (f) { gboolean w = g_file_replace_contents (f, "saved by probe\n", 15, NULL, FALSE, 0, NULL, NULL, &e); say ("%s input:filedialog saved %s %s", w ? "ok" : "not ok", g_file_peek_path (f), w ? "" : e->message); }
  else say ("say input:filedialog save: %s", e->message);
}
static void colored (GObject *o, GAsyncResult *r, gpointer d)
{
  GError *e = NULL;
  GdkRGBA *c = gtk_color_dialog_choose_rgba_finish (GTK_COLOR_DIALOG (o), r, &e);
  if (c) { char *s = gdk_rgba_to_string (c); say ("ok input:colordialog %s", s); }
  else say ("say input:colordialog %s", e->message);
}
static void fonted (GObject *o, GAsyncResult *r, gpointer d)
{
  GError *e = NULL;
  PangoFontDescription *f = gtk_font_dialog_choose_font_finish (GTK_FONT_DIALOG (o), r, &e);
  if (f) say ("ok input:fontdialog %s", pango_font_description_to_string (f));
  else say ("say input:fontdialog %s", e->message);
}
static void launched (GObject *o, GAsyncResult *r, gpointer d)
{
  GError *e = NULL;
  gboolean ok = gtk_uri_launcher_launch_finish (GTK_URI_LAUNCHER (o), r, &e);
  say ("%s input:urilauncher %s", ok ? "ok" : "not ok", ok ? "launched" : e->message);
}

/* list with 50000 rows */
static GtkWidget *list; static GtkListItemFactory *factory; static guint bound_max;
static void setup_row (GtkListItemFactory *f, GtkListItem *i) { gtk_list_item_set_child (i, gtk_label_new (NULL)); }
static void bind_row (GtkListItemFactory *f, GtkListItem *i)
{
  guint p = gtk_list_item_get_position (i);
  if (p > bound_max) bound_max = p;
  gtk_label_set_label (GTK_LABEL (gtk_list_item_get_child (i)), gtk_string_object_get_string (gtk_list_item_get_item (i)));
}

static gboolean report (gpointer d)
{
  static int n; n++;
  GdkSurface *s = gtk_native_get_surface (GTK_NATIVE (win));
  if (eq ("scale") || eq ("dark"))
    {
      gboolean dark = FALSE; int scheme = -1;
      g_object_get (gtk_settings_get_default (), "gtk-application-prefer-dark-theme", &dark, NULL);
      say ("say scale %g factor %d window %dx%d prefer-dark %d", gdk_surface_get_scale (s), gtk_widget_get_scale_factor (win), gtk_widget_get_width (win), gtk_widget_get_height (win), dark);
    }
  if (eq ("list") && n == 2)
    {
      gtk_list_view_scroll_to (GTK_LIST_VIEW (list), 49999, GTK_LIST_SCROLL_NONE, NULL);
    }
  if (eq ("list") && n == 4) say ("%s input:list50k last bound row %u", bound_max == 49999 ? "ok" : "not ok", bound_max);
  if (eq ("state")) say ("say state maximized %d fullscreen %d %dx%d", gtk_window_is_maximized (GTK_WINDOW (win)), gtk_window_is_fullscreen (GTK_WINDOW (win)), gtk_widget_get_width (win), gtk_widget_get_height (win));
  return n < 40;
}

static void changed (GtkEditable *e) { say ("say entry '%s'", gtk_editable_get_text (e)); }
static void preedit (GtkText *t, const char *s) { say ("say preedit '%s'", s); }
static gboolean key (GtkEventControllerKey *c, guint v, guint code, GdkModifierType m)
{
  say ("say key %s mods %x", gdk_keyval_name (v), m & 0xff); return FALSE;
}
static void pressed (GtkGestureClick *g, int n, double x, double y) { say ("ok input:gestures press n=%d %d,%d", n, (int) x, (int) y); }
static void longp (GtkGestureLongPress *g, double x, double y) { say ("ok input:gestures longpress %d,%d", (int) x, (int) y); }
static void dragged (GtkGestureDrag *g, double x, double y) { say ("ok input:gestures drag %d,%d", (int) x, (int) y); }
static void swiped (GtkGestureSwipe *g, double x, double y) { say ("say input:gestures swipe %d,%d", (int) x, (int) y); }
static void scrolled (GtkAdjustment *a) { say ("say scroll %d", (int) gtk_adjustment_get_value (a)); }
static GdkContentProvider *drag_prep (GtkDragSource *s, double x, double y) { say ("say dnd prepare"); return gdk_content_provider_new_typed (G_TYPE_STRING, "dragged-text"); }
static gboolean dropped (GtkDropTarget *t, const GValue *v, double x, double y)
{
  if (G_VALUE_HOLDS_STRING (v)) say ("ok input:dnd-window dropped '%s' %d,%d", g_value_get_string (v), (int) x, (int) y);
  else if (G_VALUE_HOLDS (v, GDK_TYPE_FILE_LIST))
    {
      for (GSList *l = gdk_file_list_get_files (g_value_get_boxed (v)); l; l = l->next)
        { char *c = NULL; gsize n = 0; g_file_load_contents (l->data, NULL, &c, &n, NULL, NULL); say ("ok input:dnd-computer %s %u bytes", g_file_peek_path (l->data), (unsigned) n); }
    }
  return TRUE;
}
static void realized (GtkGLArea *a)
{
  gtk_gl_area_make_current (a);
  GError *e = gtk_gl_area_get_error (a);
  if (e) say ("not ok input:glarea %s", e->message);
}
static gboolean render (GtkGLArea *a, GdkGLContext *c)
{
  static int done;
  int maj, min; gdk_gl_context_get_version (c, &maj, &min);
  void (*cc)(float,float,float,float) = (void *) g_module_supported () ? NULL : NULL; (void) cc;
  if (!done++) say ("ok input:glarea rendered, GL%s %d.%d", gdk_gl_context_get_use_es (c) ? " ES" : "", maj, min);
  return TRUE;
}
static void popped (GtkButton *b, GtkPopover *p) { gtk_popover_popup (p); }

static void activate (GtkApplication *app)
{
  win = gtk_application_window_new (app);
  gtk_window_set_title (GTK_WINDOW (win), "probe");
  gtk_window_set_default_size (GTK_WINDOW (win), 600, 400);
  box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 4);
  gtk_window_set_child (GTK_WINDOW (win), box);
  GtkEventController *k = gtk_event_controller_key_new ();
  g_signal_connect (k, "key-pressed", G_CALLBACK (key), NULL);
  gtk_event_controller_set_propagation_phase (k, GTK_PHASE_CAPTURE);
  gtk_widget_add_controller (win, k);
  if (eq ("keys"))
    {
      entry = gtk_text_new (); gtk_box_append (GTK_BOX (box), entry);
      g_signal_connect (entry, "changed", G_CALLBACK (changed), NULL);
      g_signal_connect (entry, "preedit-changed", G_CALLBACK (preedit), NULL);
      gtk_widget_grab_focus (entry);
    }
  if (eq ("gesture"))
    {
      GtkWidget *a = gtk_drawing_area_new (); gtk_widget_set_size_request (a, 400, 300); gtk_box_append (GTK_BOX (box), a);
      GtkGesture *g = gtk_gesture_click_new (); g_signal_connect (g, "pressed", G_CALLBACK (pressed), NULL); gtk_widget_add_controller (a, GTK_EVENT_CONTROLLER (g));
      g = gtk_gesture_long_press_new (); g_signal_connect (g, "pressed", G_CALLBACK (longp), NULL); gtk_widget_add_controller (a, GTK_EVENT_CONTROLLER (g));
      g = gtk_gesture_drag_new (); g_signal_connect (g, "drag-end", G_CALLBACK (dragged), NULL); gtk_widget_add_controller (a, GTK_EVENT_CONTROLLER (g));
      g = gtk_gesture_swipe_new (); g_signal_connect (g, "swipe", G_CALLBACK (swiped), NULL); gtk_widget_add_controller (a, GTK_EVENT_CONTROLLER (g));
    }
  if (eq ("scroll"))
    {
      GtkWidget *sw = gtk_scrolled_window_new (); gtk_widget_set_vexpand (sw, TRUE); gtk_box_append (GTK_BOX (box), sw);
      GtkWidget *v = gtk_box_new (GTK_ORIENTATION_VERTICAL, 0);
      for (int i = 0; i < 200; i++) { char *t = g_strdup_printf ("line %d", i); gtk_box_append (GTK_BOX (v), gtk_label_new (t)); }
      gtk_scrolled_window_set_child (GTK_SCROLLED_WINDOW (sw), v);
      g_signal_connect (gtk_scrolled_window_get_vadjustment (GTK_SCROLLED_WINDOW (sw)), "value-changed", G_CALLBACK (scrolled), NULL);
    }
  if (eq ("dnd"))
    {
      GtkWidget *s = gtk_button_new_with_label ("SOURCE"), *t = gtk_label_new ("TARGET");
      gtk_widget_set_size_request (s, 300, 100); gtk_widget_set_size_request (t, 300, 200);
      gtk_box_append (GTK_BOX (box), s); gtk_box_append (GTK_BOX (box), t);
      GtkDragSource *ds = gtk_drag_source_new (); g_signal_connect (ds, "prepare", G_CALLBACK (drag_prep), NULL); gtk_widget_add_controller (s, GTK_EVENT_CONTROLLER (ds));
      GtkDropTarget *dt = gtk_drop_target_new (G_TYPE_INVALID, GDK_ACTION_COPY);
      GType types[2] = { G_TYPE_STRING, GDK_TYPE_FILE_LIST }; gtk_drop_target_set_gtypes (dt, types, 2);
      g_signal_connect (dt, "drop", G_CALLBACK (dropped), NULL); gtk_widget_add_controller (t, GTK_EVENT_CONTROLLER (dt));
    }
  if (eq ("list"))
    {
      GtkStringList *m = gtk_string_list_new (NULL);
      for (int i = 0; i < 50000; i++) { char b[32]; snprintf (b, sizeof b, "row %d", i); gtk_string_list_append (m, b); }
      factory = gtk_signal_list_item_factory_new ();
      g_signal_connect (factory, "setup", G_CALLBACK (setup_row), NULL); g_signal_connect (factory, "bind", G_CALLBACK (bind_row), NULL);
      list = gtk_list_view_new (GTK_SELECTION_MODEL (gtk_single_selection_new (G_LIST_MODEL (m))), factory);
      GtkWidget *sw = gtk_scrolled_window_new (); gtk_widget_set_vexpand (sw, TRUE); gtk_scrolled_window_set_child (GTK_SCROLLED_WINDOW (sw), list); gtk_box_append (GTK_BOX (box), sw);
    }
  if (eq ("glarea"))
    {
      GtkWidget *a = gtk_gl_area_new (); gtk_widget_set_size_request (a, 400, 300); gtk_box_append (GTK_BOX (box), a);
      g_signal_connect (a, "realize", G_CALLBACK (realized), NULL); g_signal_connect (a, "render", G_CALLBACK (render), NULL);
    }
  if (eq ("popover"))
    {
      GtkWidget *grid = gtk_grid_new (); gtk_box_append (GTK_BOX (box), grid);
      gtk_widget_set_vexpand (grid, TRUE); gtk_widget_set_hexpand (grid, TRUE);
      for (int i = 0; i < 4; i++)
        {
          GtkWidget *b = gtk_button_new_with_label ("open"), *p = gtk_popover_new (), *l = gtk_label_new ("A POPOVER\nAT THE EDGE\nof the window\nfour lines");
          gtk_popover_set_child (GTK_POPOVER (p), l); gtk_widget_set_parent (p, b);
          gtk_widget_set_hexpand (b, TRUE); gtk_widget_set_vexpand (b, TRUE);
          gtk_widget_set_halign (b, i % 2 ? GTK_ALIGN_END : GTK_ALIGN_START); gtk_widget_set_valign (b, i / 2 ? GTK_ALIGN_END : GTK_ALIGN_START);
          g_signal_connect (b, "clicked", G_CALLBACK (popped), p);
          gtk_grid_attach (GTK_GRID (grid), b, i % 2, i / 2, 1, 1);
        }
    }
  if (eq ("video"))
    {
      GFile *f = g_file_new_for_path ("video.webm");
      GtkWidget *v = gtk_video_new_for_file (f); gtk_widget_set_size_request (v, 400, 300); gtk_box_append (GTK_BOX (box), v);
      GtkMediaStream *m = gtk_video_get_media_stream (GTK_VIDEO (v));
      say ("say video stream %s error %s", m ? G_OBJECT_TYPE_NAME (m) : "none", m && gtk_media_stream_get_error (m) ? gtk_media_stream_get_error (m)->message : "(none)");
    }
  if (eq ("hidpi"))
    {
      GtkWidget *i = gtk_image_new_from_icon_name ("document-open-symbolic"); gtk_image_set_pixel_size (GTK_IMAGE (i), 96); gtk_box_append (GTK_BOX (box), i);
      i = gtk_image_new_from_icon_name ("folder"); gtk_image_set_pixel_size (GTK_IMAGE (i), 96); gtk_box_append (GTK_BOX (box), i);
    }
  gtk_window_present (GTK_WINDOW (win));
  GdkClipboard *cb = gtk_widget_get_clipboard (win);
  if (eq ("clip"))
    {
      gdk_clipboard_set_text (cb, "from the program");
      gdk_clipboard_read_text_async (cb, NULL, got_text, "from the program");
    }
  if (eq ("clipimg"))
    {
      gdk_clipboard_set_texture (cb, checker (64, 48));
      gdk_clipboard_read_texture_async (cb, NULL, got_image, NULL);
    }
  if (eq ("clipin")) g_timeout_add_seconds (4, (GSourceFunc) (void *) clip_read, NULL);
  if (eq ("open")) gtk_file_dialog_open (gtk_file_dialog_new (), GTK_WINDOW (win), NULL, opened, NULL);
  if (eq ("save")) { GtkFileDialog *d = gtk_file_dialog_new (); gtk_file_dialog_set_initial_name (d, "out.txt"); gtk_file_dialog_save (d, GTK_WINDOW (win), NULL, saved, NULL); }
  if (eq ("color")) gtk_color_dialog_choose_rgba (gtk_color_dialog_new (), GTK_WINDOW (win), NULL, NULL, colored, NULL);
  if (eq ("font")) gtk_font_dialog_choose_font (gtk_font_dialog_new (), GTK_WINDOW (win), NULL, NULL, fonted, NULL);
  if (eq ("uri")) gtk_uri_launcher_launch (gtk_uri_launcher_new ("https://example.org/"), GTK_WINDOW (win), NULL, launched, NULL);
  if (eq ("notify"))
    {
      GNotification *n = g_notification_new ("probe title"); g_notification_set_body (n, "probe body");
      g_application_send_notification (G_APPLICATION (app), "n1", n);
      say ("say input:notification sent");
    }
  g_timeout_add_seconds (1, report, NULL);
}

int main (int argc, char **argv)
{
  mode = argc > 1 ? argv[1] : "keys";
  GtkApplication *app = gtk_application_new ("org.orivon.probe", G_APPLICATION_NON_UNIQUE);
  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);
  return g_application_run (G_APPLICATION (app), 1, argv);
}
