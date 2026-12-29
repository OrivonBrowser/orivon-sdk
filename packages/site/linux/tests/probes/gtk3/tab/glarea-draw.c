/* A triangle in a GtkGLArea with GDK_GL=gles, its vertex array bound in the context GTK gives: built with
   pkg-config gtk+-3.0. Prints the error of the draw, which Mesa answers with none. */
#include <gtk/gtk.h>
#include <epoxy/gl.h>
#include <stdio.h>

static GLuint program, vao;
static int drawn;
static GLuint shader (GLenum kind, const char *source) {
  GLuint s = glCreateShader (kind); glShaderSource (s, 1, &source, NULL); glCompileShader (s); return s;
}
static void realized (GtkGLArea *a) {
  gtk_gl_area_make_current (a);
  if (gtk_gl_area_get_error (a)) { printf ("not ok glarea-context %s\n", gtk_gl_area_get_error (a)->message); return; }
  program = glCreateProgram ();
  glAttachShader (program, shader (GL_VERTEX_SHADER, "#version 300 es\nlayout(location=0) in vec2 p; void main () { gl_Position = vec4 (p, 0.0, 1.0); }"));
  glAttachShader (program, shader (GL_FRAGMENT_SHADER, "#version 300 es\nprecision mediump float; out vec4 c; void main () { c = vec4 (1.0, 0.0, 0.0, 1.0); }"));
  glLinkProgram (program);
  static const float corners[] = { -1, -1, 1, -1, 0, 1 };
  GLuint buffer;
  glGenVertexArrays (1, &vao); glBindVertexArray (vao);
  glGenBuffers (1, &buffer); glBindBuffer (GL_ARRAY_BUFFER, buffer); glBufferData (GL_ARRAY_BUFFER, sizeof corners, corners, GL_STATIC_DRAW);
  glEnableVertexAttribArray (0); glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, 0);
  glBindVertexArray (0);
}
static gboolean render (GtkGLArea *a, GdkGLContext *c) {
  glClearColor (0, 1, 0, 1); glClear (GL_COLOR_BUFFER_BIT);
  while (glGetError () != GL_NO_ERROR) ;
  glUseProgram (program); glBindVertexArray (vao); glDrawArrays (GL_TRIANGLES, 0, 3);
  GLenum error = glGetError ();
  if (!drawn++) printf (error ? "not ok glarea-draw error 0x%x\n" : "ok glarea-draw\n", error);
  fflush (stdout);
  return TRUE;
}
int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *a = gtk_gl_area_new ();
  g_signal_connect (a, "realize", G_CALLBACK (realized), NULL);
  g_signal_connect (a, "render", G_CALLBACK (render), NULL);
  gtk_container_add (GTK_CONTAINER (w), a);
  gtk_widget_show_all (w);
  g_signal_connect (w, "destroy", G_CALLBACK (gtk_main_quit), NULL);
  gtk_main ();
  return 0;
}
