/* GTK 3's own clipboard and primary selection, through GTK's blocking calls. Keys: 1 copy text, 2 a picture, 3 a URI
   list, 4 text with HTML, 5 print what the clipboard holds, 6 set the primary selection, 7 print the entry,
   8 show GTK's own file dialog (GtkFileChooserDialog) on the working folder. A middle
   click in the entry pastes the primary selection, as GTK does. */
#include <gtk/gtk.h>
#include <string.h>

static GtkWidget *entry;
static void say (const char *s) { g_print ("%s\n", s); }

static void get_uris (GtkClipboard *c, GtkSelectionData *d, guint info, gpointer u) {
  static char *uris[] = { "file:///tmp/a%20b", "https://example.org/x", NULL };
  gtk_selection_data_set_uris (d, uris);
}
static void get_html (GtkClipboard *c, GtkSelectionData *d, guint info, gpointer u) {
  if (info == 0) gtk_selection_data_set (d, gdk_atom_intern ("text/html", FALSE), 8, (const guchar *) "<i>gtk</i>", 10);
  else gtk_selection_data_set_text (d, "gtk plain", -1);
}

static void report (void) {
  GtkClipboard *c = gtk_clipboard_get (GDK_SELECTION_CLIPBOARD);
  GdkAtom *targets = NULL; gint n = 0;
  if (!gtk_clipboard_wait_for_targets (c, &targets, &n)) { say ("gtk nothing"); return; }
  GString *line = g_string_new ("gtk targets");
  for (int i = 0; i < n; i++) { char *name = gdk_atom_name (targets[i]); if (strstr (name, "image/") == name && strcmp (name, "image/png")) { g_free (name); continue; } g_string_append_printf (line, " %s", name); g_free (name); }
  say (line->str);
  char *text = gtk_clipboard_wait_for_text (c);
  if (text) g_print ("gtk text [%.80s] %zu\n", text, strlen (text));
  GdkPixbuf *p = gtk_clipboard_wait_for_image (c);
  if (p) g_print ("gtk image %dx%d first %02x%02x%02x\n", gdk_pixbuf_get_width (p), gdk_pixbuf_get_height (p), gdk_pixbuf_get_pixels (p)[0], gdk_pixbuf_get_pixels (p)[1], gdk_pixbuf_get_pixels (p)[2]);
  char **uris = gtk_clipboard_wait_for_uris (c);
  if (uris) for (int i = 0; uris[i]; i++) g_print ("gtk uri %s\n", uris[i]);
  GtkSelectionData *h = gtk_clipboard_wait_for_contents (c, gdk_atom_intern ("text/html", FALSE));
  if (h) g_print ("gtk html %d [%.*s]\n", gtk_selection_data_get_length (h), gtk_selection_data_get_length (h) > 80 ? 80 : gtk_selection_data_get_length (h), gtk_selection_data_get_data (h));
  say ("gtk done");
}

static gboolean key (GtkWidget *w, GdkEventKey *e, gpointer u) {
  GtkClipboard *c = gtk_clipboard_get (GDK_SELECTION_CLIPBOARD);
  switch (e->keyval) {
    case GDK_KEY_1: gtk_clipboard_set_text (c, "gtk-copy h\xc3\xa9 \xf0\x9f\x98\x80", -1); say ("copied text"); return TRUE;
    case GDK_KEY_2: {
      GdkPixbuf *p = gdk_pixbuf_new (GDK_COLORSPACE_RGB, TRUE, 8, 16, 9); gdk_pixbuf_fill (p, 0x2266aaff);
      gtk_clipboard_set_image (c, p); say ("copied image"); return TRUE;
    }
    case GDK_KEY_3: { GtkTargetEntry t[] = { { "text/uri-list", 0, 0 } }; gtk_clipboard_set_with_data (c, t, 1, get_uris, NULL, NULL); say ("copied uris"); return TRUE; }
    case GDK_KEY_4: {
      GtkTargetEntry t[] = { { "text/html", 0, 0 }, { "text/plain;charset=utf-8", 0, 1 } };
      gtk_clipboard_set_with_data (c, t, 2, get_html, NULL, NULL); say ("copied html"); return TRUE;
    }
    case GDK_KEY_5: report (); return TRUE;
    case GDK_KEY_6: gtk_clipboard_set_text (gtk_clipboard_get (GDK_SELECTION_PRIMARY), "from-primary", -1); say ("set primary"); return TRUE;
    case GDK_KEY_8: {
      GtkWidget *d = gtk_file_chooser_dialog_new ("Files", GTK_WINDOW (w), GTK_FILE_CHOOSER_ACTION_OPEN, "_Cancel", GTK_RESPONSE_CANCEL, "_Open", GTK_RESPONSE_ACCEPT, NULL);
      gtk_file_chooser_set_current_folder (GTK_FILE_CHOOSER (d), g_get_current_dir ());
      g_signal_connect (d, "response", G_CALLBACK (gtk_widget_destroy), NULL);
      gtk_widget_show (d); say ("own dialog shown"); return TRUE;
    }
    case GDK_KEY_7: g_print ("entry [%s]\n", gtk_entry_get_text (GTK_ENTRY (entry))); return TRUE;
  }
  return FALSE;
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  gtk_init (&argc, &argv);
  GtkWidget *win = gtk_window_new (GTK_WINDOW_TOPLEVEL);
  GtkWidget *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 0);
  entry = gtk_entry_new ();
  gtk_box_pack_start (GTK_BOX (box), entry, FALSE, FALSE, 0);
  gtk_container_add (GTK_CONTAINER (win), box);
  g_signal_connect (win, "key-press-event", G_CALLBACK (key), NULL);
  g_signal_connect (win, "destroy", gtk_main_quit, NULL);
  gtk_widget_show_all (win);
  gtk_widget_grab_focus (entry);
  say ("gtk ready");
  gtk_main ();
  return 0;
}
