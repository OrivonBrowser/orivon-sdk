/* turns.c: two windows opened in turn, 200 times. Each takes the keyboard as it opens, so each is drawn as the window in
 * use from its first picture on: none greyed (backdrop) at first and repainted a moment later. */
#include <gtk/gtk.h>
#include <stdio.h>

static int drawn, backdrop;

static gboolean first_draw (GtkWidget *w, cairo_t *cr, gpointer data) {
  (void) cr; (void) data;
  if (!g_object_get_data (G_OBJECT (w), "seen")) {
    g_object_set_data (G_OBJECT (w), "seen", w);
    if (gtk_widget_get_state_flags (w) & GTK_STATE_FLAG_BACKDROP) backdrop++;
    drawn++;
  }
  return FALSE;
}

static GtkWidget *show (const char *title) {
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL);
  int before = drawn;
  gtk_window_set_title (GTK_WINDOW (w), title);
  gtk_container_add (GTK_CONTAINER (w), gtk_button_new_with_label (title));
  g_signal_connect_after (w, "draw", G_CALLBACK (first_draw), NULL);
  gtk_widget_show_all (w);
  gint64 end = g_get_monotonic_time () + 5 * G_USEC_PER_SEC;
  while (drawn == before && g_get_monotonic_time () < end) gtk_main_iteration_do (FALSE);
  return w;
}

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  for (int i = 0; i < 100; i++) {
    GtkWidget *a = show ("first"), *b = show ("second");
    gtk_widget_destroy (b);
    gtk_widget_destroy (a);
    while (gtk_events_pending ()) gtk_main_iteration ();
  }
  printf ("%s gtk3-turns drawn=%d greyed-at-first-draw=%d\n", drawn == 200 && backdrop == 0 ? "ok" : "not ok", drawn, backdrop);
  printf ("done\n");
  return 0;
}
