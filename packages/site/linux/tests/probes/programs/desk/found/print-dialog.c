// GtkPrintOperation in a tab: a dialog should open, or the operation say why not. With the portal (GTK_USE_PORTAL=1,
// which the session sets) GTK asks org.freedesktop.portal.Print, and prints what came of it.
#include <gtk/gtk.h>
#include <stdio.h>

static void drawn(GtkPrintOperation *op, GtkPrintContext *context, int page, gpointer data) {}

int main(int argc, char **argv)
{
  gtk_init(&argc, &argv);
  GtkPrintOperation *op = gtk_print_operation_new();
  gtk_print_operation_set_n_pages(op, 1);
  g_signal_connect(op, "draw-page", G_CALLBACK(drawn), NULL);
  GError *error = NULL;
  puts("asking");
  fflush(stdout);
  GtkPrintOperationResult result = gtk_print_operation_run(op, GTK_PRINT_OPERATION_ACTION_PRINT_DIALOG, NULL, &error);
  printf("result %d %s\n", result, error ? error->message : "-");
  return 0;
}
