/* A GtkGLArea where no context is given (a page's contexts all taken, or WebGL2 lost): the widget says so and the program
   goes on. Link with -Wl,--wrap=eglCreateContext, which stands for the refusal. */
#include <gtk/gtk.h>
#include <epoxy/egl.h>

EGLContext __wrap_eglCreateContext(EGLDisplay dpy, EGLConfig config, EGLContext share, const EGLint *attribs) {
  g_print("refusing a context\n");
  return EGL_NO_CONTEXT;
}

static gboolean done(gpointer area) {
  GError *error = gtk_gl_area_get_error(GTK_GL_AREA(area));
  g_print("%s gtk3.glarea-refused %s\n", error ? "ok" : "not ok", error ? error->message : "no error in the widget");
  gtk_main_quit();
  return G_SOURCE_REMOVE;
}

int main(int argc, char **argv) {
  gtk_init(&argc, &argv);
  GtkWidget *win = gtk_window_new(GTK_WINDOW_TOPLEVEL), *area = gtk_gl_area_new();
  gtk_window_set_default_size(GTK_WINDOW(win), 400, 300);
  gtk_container_add(GTK_CONTAINER(win), area);
  gtk_widget_show_all(win);
  g_timeout_add(2000, done, area);
  gtk_main();
  return 0;
}
