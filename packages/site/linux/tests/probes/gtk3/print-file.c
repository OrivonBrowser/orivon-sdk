/* print-file.c: the printer "Print to File" is there, and a job sent to it writes a PDF. */
#include <gtk/gtk.h>
#include <gtk/gtkunixprint.h>
#include <sys/stat.h>
#include <stdio.h>
#include <string.h>

static GtkPrinter *found;
static gboolean each (GtkPrinter *p, gpointer d) {
  printf ("printer %s virtual=%d pdf=%d\n", gtk_printer_get_name (p), gtk_printer_is_virtual (p), gtk_printer_accepts_pdf (p));
  if (gtk_printer_is_virtual (p)) found = g_object_ref (p);
  return FALSE;
}
static void sent (GtkPrintJob *job, gpointer d, const GError *e) {
  struct stat st = { 0 };
  stat ("/tmp/job.pdf", &st);
  printf ("%s print-to-file-job %s size>300=%d\n", !e && st.st_size > 300 ? "ok" : "not ok", e ? e->message : "sent", st.st_size > 300);
  gtk_main_quit ();
}
static gboolean end (gpointer d) { puts ("not ok print-to-file-job timeout"); gtk_main_quit (); return G_SOURCE_REMOVE; }

int main (int argc, char **argv) {
  gtk_init (&argc, &argv);
  gtk_enumerate_printers (each, NULL, NULL, TRUE);
  printf ("%s print-to-file-listed\n", found ? "ok" : "not ok");
  if (found) {
    GtkPrintSettings *s = gtk_print_settings_new ();
    gtk_print_settings_set (s, GTK_PRINT_SETTINGS_OUTPUT_URI, "file:///tmp/job.pdf");
    gtk_print_settings_set (s, GTK_PRINT_SETTINGS_OUTPUT_FILE_FORMAT, "pdf");
    GtkPrintJob *job = gtk_print_job_new ("probe", found, s, gtk_page_setup_new ());
    GError *e = NULL;
    cairo_surface_t *surface = gtk_print_job_get_surface (job, &e);
    if (surface) {
      cairo_t *cr = cairo_create (surface);
      cairo_rectangle (cr, 20, 20, 200, 100);
      cairo_fill (cr);
      cairo_show_page (cr);
      cairo_destroy (cr);
      cairo_surface_finish (surface);
      gtk_print_job_send (job, sent, NULL, NULL);
      g_timeout_add (10000, end, NULL);
      gtk_main ();
    } else printf ("not ok print-to-file-job %s\n", e->message);
  }
  printf ("done\n");
  return 0;
}
