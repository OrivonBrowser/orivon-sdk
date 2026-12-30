/* Built by hand (pkg-config gtk+-3.0 epoxy) and run with the GTK data as --files. The triangle of a GtkGLArea as GTK 3's demo draws one: buffers made at realize, attribute 0, glDrawArrays. */
#include <gtk/gtk.h>
#include <epoxy/gl.h>
#include <stdio.h>
static GLuint vao, buf, prog, mvp; static int drawn;
static const float v[] = { 0.0f,0.5f,0.0f,1.0f, 0.5f,-0.366f,0.0f,1.0f, -0.5f,-0.366f,0.0f,1.0f };
static GLuint sh (GLenum t, const char *s) { GLuint o = glCreateShader (t); glShaderSource (o, 1, &s, 0); glCompileShader (o);
  GLint ok; glGetShaderiv (o, GL_COMPILE_STATUS, &ok); if (!ok) { char l[512]; glGetShaderInfoLog (o, 512, 0, l); printf ("not ok tri-compile %s\n", l); } return o; }
static void check (const char *at) { GLenum e = glGetError (); if (e) printf ("not ok tri-%s 0x%x\n", at, e); }
static void realized (GtkGLArea *a) {
  gtk_gl_area_make_current (a);
  glGenVertexArrays (1, &vao); glBindVertexArray (vao);
  glGenBuffers (1, &buf); glBindBuffer (GL_ARRAY_BUFFER, buf); glBufferData (GL_ARRAY_BUFFER, sizeof v, v, GL_STATIC_DRAW); glBindBuffer (GL_ARRAY_BUFFER, 0);
  prog = glCreateProgram ();
  glAttachShader (prog, sh (GL_VERTEX_SHADER, "attribute vec4 position; uniform mat4 mvp; void main(){gl_Position=mvp*position;}"));
  glAttachShader (prog, sh (GL_FRAGMENT_SHADER, "precision highp float; void main(){ float l = gl_FragCoord.y/400.0; gl_FragColor=vec4(1.0-l,0.0,l,1.0);}"));
  glLinkProgram (prog); mvp = glGetUniformLocation (prog, "mvp"); check ("realize");
}
static gboolean render (GtkGLArea *a, GdkGLContext *c) {
  static const float m[16] = {1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1};
  glClearColor (0.5, 0.5, 0.5, 1); glClear (GL_COLOR_BUFFER_BIT); check ("clear");
  glUseProgram (prog); check ("use"); glUniformMatrix4fv (mvp, 1, GL_FALSE, m);
  glBindBuffer (GL_ARRAY_BUFFER, buf); glEnableVertexAttribArray (0); glVertexAttribPointer (0, 4, GL_FLOAT, GL_FALSE, 0, 0); check ("pointer");
  glDrawArrays (GL_TRIANGLES, 0, 3); check ("draw");
  unsigned char p[4]; GLint vp[4]; glGetIntegerv (GL_VIEWPORT, vp); glReadPixels (vp[2]/2, vp[3]/2, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  if (!drawn++) printf ("%s tri-centre %d %d %d\n", p[0] != p[1] ? "ok" : "not ok", p[0], p[1], p[2]);
  glDisableVertexAttribArray (0); glBindBuffer (GL_ARRAY_BUFFER, 0); glUseProgram (0); glFlush (); fflush (stdout); return TRUE;
}
int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *a = gtk_gl_area_new ();
  g_signal_connect (a, "realize", G_CALLBACK (realized), NULL); g_signal_connect (a, "render", G_CALLBACK (render), NULL);
  gtk_container_add (GTK_CONTAINER (w), a); gtk_widget_show_all (w); gtk_main (); return 0;
}
