/* busy-compose.c: text an input method commits lands after what was typed before it, however slowly the program handles
 * its keys. Each key press takes 300 ms here. Type "Hello " and then an accented e: the entry must read "Hello é". */
#include <gtk/gtk.h>
#include <stdio.h>
#include <string.h>

static gboolean slow (GtkWidget *w, GdkEventKey *e, gpointer data) {
  (void) w; (void) e; (void) data;
  g_usleep (300000);
  return FALSE;
}

static void changed (GtkEditable *entry, gpointer data) {
  const char *text = gtk_entry_get_text (GTK_ENTRY (entry));
  (void) data;
  printf ("entry [%s]\n", text);
  if (g_utf8_strlen (text, -1) == 7) {
    printf ("%s gtk3-busy-compose [%s]\ndone\n", strcmp (text, "Hello é") == 0 ? "ok" : "not ok", text);
  }
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  gtk_init (&argc, &argv);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *entry = gtk_entry_new ();
  gtk_container_add (GTK_CONTAINER (w), entry);
  g_signal_connect (w, "key-press-event", G_CALLBACK (slow), NULL);
  g_signal_connect (entry, "changed", G_CALLBACK (changed), NULL);
  gtk_widget_show_all (w);
  gtk_widget_grab_focus (entry);
  puts ("ready");
  gtk_main ();
  return 0;
}
