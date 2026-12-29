/* A GTK 4 window with a text field and a button that greets. The same source builds for Linux and for the web. */
#include <gtk/gtk.h>

static void greet(GtkButton *button, gpointer data)
{
  GtkWidget **widgets = data;
  const char *name = gtk_editable_get_text(GTK_EDITABLE(widgets[0]));
  char *text = g_strdup_printf("Hello, %s", *name ? name : "world");
  gtk_label_set_text(GTK_LABEL(widgets[1]), text);
  g_print("%s\n", text);
  g_free(text);
}

static void activate(GtkApplication *app, gpointer data)
{
  static GtkWidget *widgets[2];
  GtkWidget *window = gtk_application_window_new(app);
  gtk_window_set_title(GTK_WINDOW(window), "Hello");
  gtk_window_set_default_size(GTK_WINDOW(window), 480, 240);

  GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 12);
  gtk_widget_set_margin_top(box, 24);
  gtk_widget_set_margin_bottom(box, 24);
  gtk_widget_set_margin_start(box, 24);
  gtk_widget_set_margin_end(box, 24);

  widgets[0] = gtk_entry_new();
  gtk_entry_set_placeholder_text(GTK_ENTRY(widgets[0]), "Your name");
  widgets[1] = gtk_label_new("");
  GtkWidget *button = gtk_button_new_with_label("Greet");
  g_signal_connect(button, "clicked", G_CALLBACK(greet), widgets);

  gtk_box_append(GTK_BOX(box), widgets[0]);
  gtk_box_append(GTK_BOX(box), button);
  gtk_box_append(GTK_BOX(box), widgets[1]);
  gtk_window_set_child(GTK_WINDOW(window), box);
  gtk_window_present(GTK_WINDOW(window));
}

int main(int argc, char **argv)
{
  GtkApplication *app = gtk_application_new("com.example.hello", G_APPLICATION_DEFAULT_FLAGS);
  g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
  int status = g_application_run(G_APPLICATION(app), argc, argv);
  g_object_unref(app);
  return status;
}
