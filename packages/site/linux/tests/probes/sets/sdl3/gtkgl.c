// GtkGLArea with no GDK_GL set: does GTK 3 get a context where EGL has OpenGL ES alone?
#include <gtk/gtk.h>
#include <epoxy/gl.h>
#include <stdio.h>
static gboolean render (GtkGLArea *a) {
  GError *e = gtk_gl_area_get_error (a);
  if (e) printf ("not ok gtk3.gles render-error %s\n", e->message);
  else { glClearColor (1, 0, 0, 1); glClear (GL_COLOR_BUFFER_BIT); unsigned char p[4] = {0}; glReadPixels (5, 5, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
    printf ("ok gtk3.gles version=\"%s\" es=%d pixel=%d,%d,%d\n", (const char *) glGetString (GL_VERSION), gdk_gl_context_get_use_es (gtk_gl_area_get_context (a)), p[0], p[1], p[2]); }
  fflush (stdout); return TRUE;
}
static void realize (GtkGLArea *a) {
  gtk_gl_area_make_current (a); GError *e = gtk_gl_area_get_error (a);
  if (e) { printf ("not ok gtk3.gles realize-error %s\n", e->message); fflush (stdout); }
}
static gboolean quit (gpointer d) { puts ("done"); gtk_main_quit (); return FALSE; }
int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *a = gtk_gl_area_new ();
  gtk_window_set_default_size (GTK_WINDOW (w), 300, 200); gtk_container_add (GTK_CONTAINER (w), a);
  g_signal_connect (a, "realize", G_CALLBACK (realize), NULL); g_signal_connect (a, "render", G_CALLBACK (render), NULL);
  gtk_widget_show_all (w); g_timeout_add_seconds (6, quit, NULL); gtk_main (); return 0;
}
