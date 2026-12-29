/* behave.c: what a GTK 3 program asks of its desktop with nobody at the keyboard. One line a check, "ok <id> <value>" or
 * "not ok <id> <what>": the lines of a run on Linux are what the tab's are compared with. */
#include <gtk/gtk.h>
#include <gtk/gtkunixprint.h>
#include <gdk/gdk.h>
#include <glib/gstdio.h>
#include <cairo-pdf.h>
#include <cairo-ps.h>
#include <cairo-svg.h>
#include <locale.h>
#include <string.h>
#include <sys/stat.h>

#define OK(id, ...) do { printf ("ok %s ", id); printf (__VA_ARGS__); printf ("\n"); fflush (stdout); } while (0)
#define NO(id, ...) do { printf ("not ok %s ", id); printf (__VA_ARGS__); printf ("\n"); fflush (stdout); } while (0)
#define SAY(c, id, ...) do { if (c) OK (id, __VA_ARGS__); else NO (id, __VA_ARGS__); } while (0)

static void pump (int ms) {
  gint64 end = g_get_monotonic_time () + (gint64) ms * 1000;
  do { while (gtk_events_pending ()) gtk_main_iteration (); g_usleep (2000); } while (g_get_monotonic_time () < end);
}

static void write_file (const char *path, const char *text, gssize n) { g_file_set_contents (path, text, n, NULL); }

static void images (void) {
  GSList *formats = gdk_pixbuf_get_formats (), *l;
  GString *names = g_string_new (NULL);
  GList *sorted = NULL, *s;
  for (l = formats; l; l = l->next) sorted = g_list_insert_sorted (sorted, gdk_pixbuf_format_get_name (l->data), (GCompareFunc) strcmp);
  for (s = sorted; s; s = s->next) g_string_append_printf (names, "%s,", (char *) s->data);
  OK ("pixbuf-formats", "%s", names->str);
  GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, TRUE, 8, 32, 16);
  gdk_pixbuf_fill (p, 0x3366ccff);
  const char *types[] = { "png", "jpeg", "tiff", "bmp", "ico", NULL };
  for (int i = 0; types[i]; i++) {
    char *path = g_strdup_printf ("/tmp/p.%s", types[i]);
    GError *e = NULL;
    char id[64];
    g_snprintf (id, sizeof id, "pixbuf-%s", types[i]);
    if (!gdk_pixbuf_save (p, path, types[i], &e, NULL)) NO (id, "save: %s", e->message);
    else {
      GdkPixbuf *q = gdk_pixbuf_new_from_file (path, &e);
      if (!q) NO (id, "load: %s", e->message);
      else OK (id, "%dx%d pixel=%02x%02x%02x", gdk_pixbuf_get_width (q), gdk_pixbuf_get_height (q), gdk_pixbuf_get_pixels (q)[0] & 0xfc, gdk_pixbuf_get_pixels (q)[1] & 0xfc, gdk_pixbuf_get_pixels (q)[2] & 0xfc);
    }
    g_clear_error (&e);
  }
  write_file ("/tmp/a.svg", "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='10'><rect width='20' height='10' fill='#ff0000'/></svg>", -1);
  GError *e = NULL;
  GdkPixbuf *q = gdk_pixbuf_new_from_file ("/tmp/a.svg", &e);
  if (q) OK ("pixbuf-svg", "%dx%d", gdk_pixbuf_get_width (q), gdk_pixbuf_get_height (q));
  else NO ("pixbuf-svg", "%s", e->message);
  g_clear_error (&e);
  GtkWidget *img = gtk_image_new_from_file ("/tmp/a.svg");
  GtkRequisition r; gtk_widget_show (img); gtk_widget_get_preferred_size (img, &r, NULL);
  OK ("image-svg-widget", "%dx%d", r.width, r.height);
}

static void icons (void) {
  const char *names[] = { "document-new", "document-open", "document-save", "edit-copy", "edit-paste", "edit-undo", "go-next", "list-add",
    "window-close-symbolic", "open-menu-symbolic", "edit-find-symbolic", "folder", "folder-open", "text-x-generic", "image-x-generic",
    "user-home", "user-trash", "dialog-information", "dialog-warning", "dialog-error", "dialog-question", "application-x-executable",
    "process-working-symbolic", "help-about", "view-refresh", "media-playback-start", "system-search", "printer", "network-server",
    "weather-clear", "face-smile", "preferences-system", "emblem-default", "starred-symbolic", "content-loading-symbolic", NULL };
  GtkIconTheme *theme = gtk_icon_theme_get_default ();
  for (int i = 0; names[i]; i++) {
    char id[80]; g_snprintf (id, sizeof id, "icon-%s", names[i]);
    for (int size = 16; size <= 48; size += 32) {
      GError *e = NULL;
      GdkPixbuf *p = gtk_icon_theme_load_icon (theme, names[i], size, GTK_ICON_LOOKUP_FORCE_SIZE, &e);
      char sid[96]; g_snprintf (sid, sizeof sid, "%s-%d", id, size);
      if (p) { OK (sid, "%dx%d", gdk_pixbuf_get_width (p), gdk_pixbuf_get_height (p)); g_object_unref (p); }
      else NO (sid, "%s", e->message);
      g_clear_error (&e);
    }
  }
}

static void settings (void) {
  GtkSettings *s = gtk_settings_get_default ();
  char *theme, *icon, *font, *layout; gboolean anim, dark; int dpi, blink, dclick;
  g_object_get (s, "gtk-theme-name", &theme, "gtk-icon-theme-name", &icon, "gtk-font-name", &font, "gtk-decoration-layout", &layout,
                "gtk-enable-animations", &anim, "gtk-application-prefer-dark-theme", &dark, "gtk-xft-dpi", &dpi, "gtk-cursor-blink", &blink,
                "gtk-double-click-time", &dclick, NULL);
  OK ("setting-theme", "%s", theme); OK ("setting-icon-theme", "%s", icon); OK ("setting-font", "%s", font);
  OK ("setting-decoration", "%s", layout); OK ("setting-animations", "%d", anim); OK ("setting-dark", "%d", dark); OK ("setting-dpi", "%d", dpi);
  g_object_set (s, "gtk-application-prefer-dark-theme", TRUE, NULL);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL);
  gtk_widget_realize (w);
  GdkRGBA c; GtkStyleContext *ctx = gtk_widget_get_style_context (w);
  gtk_style_context_lookup_color (ctx, "theme_bg_color", &c);
  SAY (c.red < 0.4, "setting-prefer-dark", "bg=%.2f", c.red);
  g_object_set (s, "gtk-application-prefer-dark-theme", FALSE, NULL);
  gtk_widget_destroy (w);
}

static void mime (void) {
  const char *files[][2] = { { "a.txt", "hello\n" }, { "b.png", "\x89PNG\r\n\x1a\n" }, { "c.pdf", "%PDF-1.4\n" }, { "d", "#!/bin/sh\n" }, { "e.c", "int x;\n" }, { "f.html", "<html></html>" } };
  for (int i = 0; i < 6; i++) {
    gboolean uncertain;
    char *t = g_content_type_guess (files[i][0], (const guchar *) files[i][1], strlen (files[i][1]), &uncertain);
    char id[32]; g_snprintf (id, sizeof id, "mime-%s", files[i][0]);
    OK (id, "%s %d", t, uncertain);
  }
  char *d = g_content_type_get_description ("text/plain");
  OK ("mime-description", "%s", d);
}

static void clipboard (void) {
  GtkClipboard *c = gtk_clipboard_get (GDK_SELECTION_CLIPBOARD);
  gtk_clipboard_set_text (c, "probe \xc3\xa9 text", -1); pump (300);
  char *t = gtk_clipboard_wait_for_text (c);
  SAY (t && !strcmp (t, "probe \xc3\xa9 text"), "clipboard-text", "%s", t ? t : "(null)");
  GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, TRUE, 8, 7, 5); gdk_pixbuf_fill (p, 0xff00ffff);
  gtk_clipboard_set_image (c, p); pump (300);
  GdkPixbuf *q = gtk_clipboard_wait_for_image (c);
  SAY (q && gdk_pixbuf_get_width (q) == 7, "clipboard-image", "%d", q ? gdk_pixbuf_get_width (q) : -1);
  GtkClipboard *sel = gtk_clipboard_get (GDK_SELECTION_PRIMARY);
  gtk_clipboard_set_text (sel, "primary", -1); pump (300);
  t = gtk_clipboard_wait_for_text (sel);
  SAY (t && !strcmp (t, "primary"), "clipboard-primary", "%s", t ? t : "(null)");
}

static void recent (void) {
  write_file ("/tmp/recent.txt", "x\n", -1);
  GtkRecentManager *m = gtk_recent_manager_get_default ();
  gboolean added = gtk_recent_manager_add_item (m, "file:///tmp/recent.txt");
  pump (1500);
  GList *items = gtk_recent_manager_get_items (m);
  SAY (added && g_list_length (items) >= 1, "recent-add", "added=%d items=%u", added, g_list_length (items));
  SAY (gtk_recent_manager_has_item (m, "file:///tmp/recent.txt"), "recent-has", "%d", gtk_recent_manager_has_item (m, "file:///tmp/recent.txt"));
}

static void monitor_changed (GFileMonitor *m, GFile *f, GFile *o, GFileMonitorEvent ev, int *n) { (*n)++; }

static void files (void) {
  g_mkdir_with_parents ("/tmp/dir", 0755);
  GFile *dir = g_file_new_for_path ("/tmp/dir");
  GError *e = NULL;
  GFileMonitor *m = g_file_monitor_directory (dir, G_FILE_MONITOR_NONE, NULL, &e);
  int n = 0;
  if (!m) NO ("file-monitor", "%s", e->message);
  else {
    g_signal_connect (m, "changed", G_CALLBACK (monitor_changed), &n);
    pump (300); write_file ("/tmp/dir/new", "x", -1); pump (3000);
    SAY (n > 0, "file-monitor", "%s events=%d", G_OBJECT_TYPE_NAME (m), n > 0);
  }
  GFile *f = g_file_new_for_path ("/tmp/dir/new");
  GFileInfo *i = g_file_query_info (f, "standard::*", 0, NULL, NULL);
  SAY (i != NULL, "file-info", "%s", i ? g_file_info_get_content_type (i) : "(null)");
  gboolean t = g_file_trash (f, NULL, &e);
  OK ("file-trash", "%d %s", t, e ? e->message : "");
  g_clear_error (&e);
  GList *mounts = g_volume_monitor_get_mounts (g_volume_monitor_get ());
  OK ("volume-mounts", "%u", g_list_length (mounts));
  GList *apps = g_app_info_get_all ();
  OK ("apps-all", "%d", apps != NULL);
  GAppInfo *a = g_app_info_get_default_for_uri_scheme ("https");
  OK ("app-for-https", "%d", a != NULL);
  g_clear_error (&e);
}

static int done_print;
static void draw_page (GtkPrintOperation *op, GtkPrintContext *ctx, int page, gpointer d) {
  cairo_t *cr = gtk_print_context_get_cairo_context (ctx);
  cairo_rectangle (cr, 10, 10, 100, 100); cairo_fill (cr);
  PangoLayout *l = gtk_print_context_create_pango_layout (ctx); pango_layout_set_text (l, "printed", -1); pango_cairo_show_layout (cr, l);
  done_print++;
}

static void printing (void) {
  GtkPrintOperation *op = gtk_print_operation_new ();
  gtk_print_operation_set_n_pages (op, 2);
  g_signal_connect (op, "draw-page", G_CALLBACK (draw_page), NULL);
  gtk_print_operation_set_export_filename (op, "/tmp/out.pdf");
  GError *e = NULL;
  GtkPrintOperationResult r = gtk_print_operation_run (op, GTK_PRINT_OPERATION_ACTION_EXPORT, NULL, &e);
  struct stat st = { 0 }; stat ("/tmp/out.pdf", &st);
  SAY (r == GTK_PRINT_OPERATION_RESULT_APPLY && st.st_size > 500 && done_print == 2, "print-export-pdf", "result=%d pages=%d big=%d %s", r, done_print, st.st_size > 500, e ? e->message : "");
}

static void surfaces (void) {
  cairo_surface_t *s = cairo_svg_surface_create ("/tmp/c.svg", 50, 50);
  cairo_t *cr = cairo_create (s); cairo_rectangle (cr, 1, 1, 10, 10); cairo_fill (cr); cairo_destroy (cr); cairo_surface_destroy (s);
  struct stat st = { 0 }; stat ("/tmp/c.svg", &st);
  SAY (st.st_size > 100, "cairo-svg-surface", "big=%d", st.st_size > 100);
  s = cairo_ps_surface_create ("/tmp/c.ps", 50, 50); cr = cairo_create (s); cairo_paint (cr); cairo_show_page (cr); cairo_destroy (cr); cairo_surface_destroy (s);
  stat ("/tmp/c.ps", &st);
  SAY (st.st_size > 100, "cairo-ps-surface", "big=%d", st.st_size > 100);
}

static void text (void) {
  PangoFontMap *map = pango_cairo_font_map_get_default ();
  PangoFontFamily **fam; int n;
  pango_font_map_list_families (map, &fam, &n);
  OK ("font-families", "%d", n >= 3);
  GtkWidget *l = gtk_label_new ("\xd7\xa9\xd7\x9c\xd7\x95\xd7\x9d \xd8\xb3\xd9\x84\xd8\xa7\xd9\x85");
  PangoLayout *layout = gtk_label_get_layout (GTK_LABEL (l));
  int w, h; pango_layout_get_pixel_size (layout, &w, &h);
  OK ("text-rtl-scripts", "unknown=%d rtl=%d", pango_layout_get_unknown_glyphs_count (layout), pango_find_base_dir ("\xd7\xa9", -1) == PANGO_DIRECTION_RTL);
  gtk_label_set_text (GTK_LABEL (l), "\xe6\x97\xa5\xe6\x9c\xac \xf0\x9f\x98\x80");
  OK ("text-cjk-emoji", "unknown=%d", pango_layout_get_unknown_glyphs_count (gtk_label_get_layout (GTK_LABEL (l))));
  gtk_label_set_text (GTK_LABEL (l), "\xce\xa9 \xd0\x96 ffi \xe2\x86\x92");
  OK ("text-greek-cyrillic", "unknown=%d", pango_layout_get_unknown_glyphs_count (gtk_label_get_layout (GTK_LABEL (l))));
}

static void locales (void) {
  const char *t = g_dgettext ("gtk30", "_Cancel");
  OK ("translation-cancel-de", "%s", t);
}

static void screen (void) {
  GdkDisplay *d = gdk_display_get_default ();
  GdkMonitor *m = gdk_display_get_monitor (d, 0);
  GdkRectangle r; gdk_monitor_get_geometry (m, &r);
  OK ("monitor", "%dx%d scale=%d mm=%d refresh=%d", r.width, r.height, gdk_monitor_get_scale_factor (m), gdk_monitor_get_width_mm (m) > 0, gdk_monitor_get_refresh_rate (m) > 0);
  GdkSeat *seat = gdk_display_get_default_seat (d);
  OK ("seat", "caps=%d", gdk_seat_get_capabilities (seat) & 7);
  const char *cursors[] = { "default", "none", "context-menu", "help", "pointer", "progress", "wait", "cell", "crosshair", "text", "vertical-text", "alias", "copy", "move", "no-drop", "not-allowed", "grab", "grabbing", "e-resize", "n-resize", "ne-resize", "nw-resize", "s-resize", "se-resize", "sw-resize", "w-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "col-resize", "row-resize", "all-scroll", "zoom-in", "zoom-out", NULL };
  int missing = 0; GString *which = g_string_new (NULL);
  for (int i = 0; cursors[i]; i++) if (!gdk_cursor_new_from_name (d, cursors[i])) { missing++; g_string_append_printf (which, "%s,", cursors[i]); }
  SAY (missing == 0, "cursors-named", "missing=%d %s", missing, which->str);
}

static gboolean task_done_flag;
static void task_fn (GTask *t, gpointer src, gpointer data, GCancellable *c) { g_usleep (20000); g_task_return_int (t, 42); }
static void task_cb (GObject *src, GAsyncResult *res, gpointer d) { task_done_flag = g_task_propagate_int (G_TASK (res), NULL) == 42; }

static void threads (void) {
  GTask *t = g_task_new (NULL, NULL, task_cb, NULL); g_task_run_in_thread (t, task_fn); pump (500);
  SAY (task_done_flag, "gtask-thread", "%d", task_done_flag);
  char *out = NULL; int status = -1; GError *e = NULL;
  gboolean s = g_spawn_command_line_sync ("sh -c 'echo spawned'", &out, NULL, &status, &e);
  OK ("spawn-shell", "%d %d %s%s", s, status, out ? g_strstrip (out) : "", e ? e->message : "");
}

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  const char *only = argc > 1 ? argv[1] : "";
  struct { const char *name; void (*fn) (void); } parts[] = { { "images", images }, { "icons", icons }, { "settings", settings }, { "mime", mime },
    { "clipboard", clipboard }, { "recent", recent }, { "files", files }, { "printing", printing }, { "surfaces", surfaces }, { "text", text },
    { "locales", locales }, { "screen", screen }, { "threads", threads } };
  for (unsigned i = 0; i < G_N_ELEMENTS (parts); i++)
    if (!*only || !strcmp (only, parts[i].name)) { printf ("part %s\n", parts[i].name); fflush (stdout); parts[i].fn (); }
  printf ("done\n");
  return 0;
}
