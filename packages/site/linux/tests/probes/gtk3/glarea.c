/* glarea.c: a GtkGLArea as a program built with pkg-config gtk+-3.0 alone has it: a context is made and clears. */
#include <gtk/gtk.h>
#include <epoxy/gl.h>
#include <stdio.h>

static int drawn;
static gboolean render (GtkGLArea *a, GdkGLContext *c) {
  glClearColor (0, 1, 0, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  if (!drawn++) printf ("ok glarea-render %s\n", (const char *) glGetString (GL_VERSION));
  return TRUE;
}
static void realized (GtkGLArea *a) {
  gtk_gl_area_make_current (a);
  GError *e = gtk_gl_area_get_error (a);
  printf ("%s glarea-context %s\n", e ? "not ok" : "ok", e ? e->message : "made");
  fflush (stdout);
}
static gboolean end (gpointer d) { if (!drawn) puts ("not ok glarea-render never"); puts ("done"); fflush (stdout); return G_SOURCE_REMOVE; }

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *a = gtk_gl_area_new ();
  g_signal_connect (a, "realize", G_CALLBACK (realized), NULL);
  g_signal_connect (a, "render", G_CALLBACK (render), NULL);
  gtk_container_add (GTK_CONTAINER (w), a);
  gtk_widget_show_all (w);
  g_timeout_add (4000, end, NULL);
  g_signal_connect (w, "destroy", G_CALLBACK (gtk_main_quit), NULL);
  gtk_main ();
  return 0;
}
