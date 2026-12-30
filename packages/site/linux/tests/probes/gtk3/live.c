// A GTK 3 program that says what happens to it: the theme, animations, scale, size and direction, each when it changes,
// and what a key asks of it. F1 adds CSS, F2 changes it, F3 prefers dark, F4 right-to-left, F5 notification,
// F6 spinner and progress, F7 reads the clipboard, F8 sets it, F9 a second window, F10 a popover.
#include <gtk/gtk.h>
#include <stdio.h>
#include <string.h>

static GtkWidget *window, *entry, *label, *spinner, *progress, *popover;
static GtkCssProvider *css;
static guint ticking, frames;

static void say (const char *fmt, ...) G_GNUC_PRINTF (1, 2);
static void say (const char *fmt, ...) {
  va_list a; va_start (a, fmt); vprintf (fmt, a); va_end (a); putchar ('\n'); fflush (stdout);
}

static gboolean state (gpointer data) {
  static char last[512];
  char now[512];
  char *theme; gboolean dark, anim; int dpi;
  GdkRGBA bg = { 0 };
  g_object_get (gtk_settings_get_default (), "gtk-theme-name", &theme, "gtk-application-prefer-dark-theme", &dark,
                "gtk-enable-animations", &anim, "gtk-xft-dpi", &dpi, NULL);
  gtk_style_context_lookup_color (gtk_widget_get_style_context (window), "theme_bg_color", &bg);
  snprintf (now, sizeof now, "state theme=%s dark=%d anim=%d dpi=%d bg=%.0f scale=%d size=%dx%d dir=%d", theme, dark, anim, dpi,
            bg.red * 255, gtk_widget_get_scale_factor (window), gtk_widget_get_allocated_width (window),
            gtk_widget_get_allocated_height (window), gtk_widget_get_default_direction ());
  g_free (theme);
  if (strcmp (now, last)) { strcpy (last, now); say ("%s", now); }
  return G_SOURCE_CONTINUE;
}

static gboolean tick (GtkWidget *w, GdkFrameClock *clock, gpointer data) { frames++; return G_SOURCE_CONTINUE; }
static gboolean rate (gpointer data) {
  if (ticking) { say ("frames %u", frames); frames = 0; }
  return G_SOURCE_CONTINUE;
}
static gboolean pulse (gpointer data) { gtk_progress_bar_pulse (GTK_PROGRESS_BAR (progress)); return ticking != 0; }

static void load_css (const char *text) {
  if (!css) {
    css = gtk_css_provider_new ();
    gtk_style_context_add_provider_for_screen (gdk_screen_get_default (), GTK_STYLE_PROVIDER (css), GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);
  }
  GError *error = NULL;
  gtk_css_provider_load_from_data (css, text, -1, &error);
  say ("css %s", error ? error->message : "loaded");
  g_clear_error (&error);
}

static gboolean key (GtkWidget *w, GdkEventKey *ev, gpointer app) {
  GtkClipboard *clip = gtk_clipboard_get (GDK_SELECTION_CLIPBOARD);
  switch (ev->keyval) {
    case GDK_KEY_F1: load_css ("button { background: #c01c28; color: white; } label { font-size: 24px; }"); break;
    case GDK_KEY_F2: load_css ("button { background: #26a269; color: black; border-radius: 20px; } entry { background: #f9f06b; }"); break;
    case GDK_KEY_F3: {
      gboolean dark;
      g_object_get (gtk_settings_get_default (), "gtk-application-prefer-dark-theme", &dark, NULL);
      g_object_set (gtk_settings_get_default (), "gtk-application-prefer-dark-theme", !dark, NULL);
      break;
    }
    case GDK_KEY_F4:
      gtk_widget_set_default_direction (gtk_widget_get_default_direction () == GTK_TEXT_DIR_RTL ? GTK_TEXT_DIR_LTR : GTK_TEXT_DIR_RTL);
      break;
    case GDK_KEY_F5: {
      GNotification *n = g_notification_new ("Probe title");
      g_notification_set_body (n, "Probe body");
      g_notification_set_default_action (n, "app.clicked");
      g_application_send_notification (G_APPLICATION (app), "one", n);
      g_object_unref (n);
      say ("notification sent");
      break;
    }
    case GDK_KEY_F6:
      if (ticking) {
        gtk_spinner_stop (GTK_SPINNER (spinner)); gtk_widget_remove_tick_callback (window, ticking); ticking = 0; say ("spinner off");
      } else {
        gtk_spinner_start (GTK_SPINNER (spinner)); ticking = gtk_widget_add_tick_callback (window, tick, NULL, NULL);
        frames = 0; g_timeout_add (100, pulse, NULL); say ("spinner on");
      }
      break;
    case GDK_KEY_F7: {
      char *text = gtk_clipboard_wait_for_text (clip);
      say ("clipboard %s", text ? text : "(none)");
      g_free (text);
      break;
    }
    case GDK_KEY_F8: gtk_clipboard_set_text (clip, "from the program \xc3\xa9", -1); say ("clipboard set"); break;
    case GDK_KEY_F9: {
      GtkWidget *d = gtk_message_dialog_new (GTK_WINDOW (window), GTK_DIALOG_MODAL, GTK_MESSAGE_QUESTION, GTK_BUTTONS_YES_NO, "A question");
      g_signal_connect (d, "response", G_CALLBACK (gtk_widget_destroy), NULL);
      gtk_widget_show (d);
      say ("dialog shown");
      break;
    }
    case GDK_KEY_F10: gtk_popover_popup (GTK_POPOVER (popover)); say ("popover shown"); break;
    default: return FALSE;
  }
  return TRUE;
}

static void changed (GtkEditable *e, gpointer d) { say ("entry %s", gtk_entry_get_text (GTK_ENTRY (e))); }
static void clicked (GtkButton *b, gpointer d) { say ("clicked"); }
static void notified (GSimpleAction *a, GVariant *p, gpointer d) { say ("notification clicked"); }
static gboolean configure (GtkWidget *w, GdkEventConfigure *ev, gpointer d) {
  static int lw, lh;
  if (ev->width != lw || ev->height != lh) { lw = ev->width; lh = ev->height; say ("configure %dx%d", lw, lh); }
  return FALSE;
}

static void activate (GtkApplication *app, gpointer data) {
  window = gtk_application_window_new (app);
  gtk_window_set_default_size (GTK_WINDOW (window), 500, 360);
  GtkWidget *bar = gtk_header_bar_new ();
  gtk_header_bar_set_title (GTK_HEADER_BAR (bar), "Live");
  gtk_header_bar_set_show_close_button (GTK_HEADER_BAR (bar), TRUE);
  gtk_window_set_titlebar (GTK_WINDOW (window), bar);
  GtkWidget *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 8);
  gtk_container_set_border_width (GTK_CONTAINER (box), 12);
  label = gtk_label_new ("Label \xd7\xa9\xd7\x9c\xd7\x95\xd7\x9d abc (1).");
  gtk_widget_set_halign (label, GTK_ALIGN_START);
  entry = gtk_entry_new ();
  GtkWidget *row = gtk_box_new (GTK_ORIENTATION_HORIZONTAL, 8);
  GtkWidget *button = gtk_button_new_with_label ("Press");
  GtkWidget *check = gtk_check_button_new_with_label ("Check");
  gtk_toggle_button_set_active (GTK_TOGGLE_BUTTON (check), TRUE);
  spinner = gtk_spinner_new ();
  gtk_widget_set_size_request (spinner, 32, 32);
  gtk_box_pack_start (GTK_BOX (row), button, FALSE, FALSE, 0);
  gtk_box_pack_start (GTK_BOX (row), check, FALSE, FALSE, 0);
  gtk_box_pack_end (GTK_BOX (row), spinner, FALSE, FALSE, 0);
  progress = gtk_progress_bar_new ();
  gtk_progress_bar_set_fraction (GTK_PROGRESS_BAR (progress), 0.3);
  popover = gtk_popover_new (button);
  GtkWidget *inside = gtk_label_new ("In a popover");
  gtk_widget_set_margin_start (inside, 20); gtk_widget_set_margin_end (inside, 20);
  gtk_widget_set_margin_top (inside, 20); gtk_widget_set_margin_bottom (inside, 20);
  gtk_container_add (GTK_CONTAINER (popover), inside);
  gtk_widget_show (inside);
  gtk_box_pack_start (GTK_BOX (box), label, FALSE, FALSE, 0);
  gtk_box_pack_start (GTK_BOX (box), entry, FALSE, FALSE, 0);
  gtk_box_pack_start (GTK_BOX (box), row, FALSE, FALSE, 0);
  gtk_box_pack_start (GTK_BOX (box), progress, FALSE, FALSE, 0);
  gtk_container_add (GTK_CONTAINER (window), box);
  g_signal_connect (window, "key-press-event", G_CALLBACK (key), app);
  g_signal_connect (window, "configure-event", G_CALLBACK (configure), NULL);
  g_signal_connect (entry, "changed", G_CALLBACK (changed), NULL);
  g_signal_connect (button, "clicked", G_CALLBACK (clicked), NULL);
  gtk_widget_show_all (window);
  gtk_widget_grab_focus (entry);
  g_timeout_add (100, state, NULL);
  g_timeout_add (1000, rate, NULL);
  say ("ready");
}

int main (int argc, char **argv) {
  GtkApplication *app = gtk_application_new ("org.example.Live", G_APPLICATION_FLAGS_NONE);
  static const GActionEntry actions[] = { { "clicked", notified, NULL, NULL, NULL } };
  g_action_map_add_action_entries (G_ACTION_MAP (app), actions, 1, NULL);
  g_signal_connect (app, "activate", G_CALLBACK (activate), NULL);
  int status = g_application_run (G_APPLICATION (app), argc, argv);
  say ("end %d", status);
  return status;
}
