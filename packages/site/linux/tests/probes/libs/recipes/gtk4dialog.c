/* GTK 4 with a modal dialog (xdg-dialog-v1, which uses xdg-shell's xdg_toplevel), in a program that links a table of
   xdg-dialog of its own under the plain names, as one with its own Wayland code does. */
#include <gtk/gtk.h>
#include <wayland-client.h>

extern const struct wl_interface xdg_wm_dialog_v1_interface;

static int frames;
static GtkWidget *win, *dialog;

static gboolean quit(gpointer app) {
  g_application_quit(G_APPLICATION(app));
  return G_SOURCE_REMOVE;
}

static gboolean done(gpointer data) {
  GtkApplication *app = data;
  gboolean ok = gtk_widget_get_mapped(win) && gtk_widget_get_mapped(dialog) && gtk_window_get_modal(GTK_WINDOW(dialog));
  g_print("%s gtk4.dialog modal dialog mapped\n", ok ? "ok" : "not ok");
  g_print("%s gtk4.own-table the program's own table keeps its name: %s\n",
          g_str_equal(xdg_wm_dialog_v1_interface.name, "xdg_wm_dialog_v1") ? "ok" : "not ok", xdg_wm_dialog_v1_interface.name);
  g_timeout_add(5000, quit, app); /* long enough for a picture */
  return G_SOURCE_REMOVE;
}

static void activate(GtkApplication *app, gpointer data) {
  win = gtk_application_window_new(app);
  gtk_window_set_title(GTK_WINDOW(win), "parent");
  gtk_window_set_default_size(GTK_WINDOW(win), 500, 350);
  gtk_window_set_child(GTK_WINDOW(win), gtk_label_new("parent window"));
  gtk_window_present(GTK_WINDOW(win));
  dialog = gtk_window_new();
  gtk_window_set_title(GTK_WINDOW(dialog), "dialog");
  gtk_window_set_transient_for(GTK_WINDOW(dialog), GTK_WINDOW(win));
  gtk_window_set_modal(GTK_WINDOW(dialog), TRUE);
  gtk_window_set_child(GTK_WINDOW(dialog), gtk_button_new_with_label("modal dialog button"));
  gtk_window_present(GTK_WINDOW(dialog));
  g_timeout_add(2000, done, app);
}

int main(int argc, char **argv) {
  GtkApplication *app = gtk_application_new("org.example.LibsfixDialog", G_APPLICATION_NON_UNIQUE);
  g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
  int status = g_application_run(G_APPLICATION(app), argc, argv);
  g_print("ended %d\n", status);
  return status;
}
