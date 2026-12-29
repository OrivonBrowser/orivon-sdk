/* GtkBuilder finds a program's own types and handlers by their names, GTK 4 and GTK 3 alike. Built with the flags of
 * gmodule-export-2.0, prints one ok/not ok line a check, then "end". */
#include <gtk/gtk.h>

#if GTK_MAJOR_VERSION == 4
#define OBJECT_ID(b, id) gtk_builder_get_object (b, id)
#else
#define OBJECT_ID(b, id) gtk_builder_get_object (b, id)
#endif

static int clicks, templated;

G_MODULE_EXPORT void probe_clicked (GtkButton *button, gpointer data) { (void) button; (void) data; clicks++; }

#define PROBE_TYPE_OWN (probe_own_get_type ())
G_DECLARE_FINAL_TYPE (ProbeOwn, probe_own, PROBE, OWN, GtkButton)
struct _ProbeOwn { GtkButton parent; };
G_DEFINE_TYPE (ProbeOwn, probe_own, GTK_TYPE_BUTTON)
static void probe_own_class_init (ProbeOwnClass *class) { (void) class; }
static void probe_own_init (ProbeOwn *self) { (void) self; }

#define PROBE_TYPE_BOXED (probe_boxed_get_type ())
G_DECLARE_FINAL_TYPE (ProbeBoxed, probe_boxed, PROBE, BOXED, GtkBox)
struct _ProbeBoxed { GtkBox parent; GtkWidget *inner; };
G_DEFINE_TYPE (ProbeBoxed, probe_boxed, GTK_TYPE_BOX)
static void templated_clicked (ProbeBoxed *self, GtkButton *button) { (void) self; (void) button; templated++; }
static const char template_ui[] =
  "<interface><template class=\"ProbeBoxed\" parent=\"GtkBox\">"
  "<child><object class=\"GtkButton\" id=\"inner\"><signal name=\"clicked\" handler=\"templated_clicked\" swapped=\"yes\"/></object></child>"
  "</template></interface>";
static void probe_boxed_class_init (ProbeBoxedClass *class) {
  GtkWidgetClass *widget = GTK_WIDGET_CLASS (class);
  GBytes *bytes = g_bytes_new_static (template_ui, sizeof template_ui - 1);
  gtk_widget_class_set_template (widget, bytes);
  gtk_widget_class_bind_template_child (widget, ProbeBoxed, inner);
  gtk_widget_class_bind_template_callback (widget, templated_clicked);
}
static void probe_boxed_init (ProbeBoxed *self) { gtk_widget_init_template (GTK_WIDGET (self)); }

static void check (const char *id, int ok, const char *seen) { printf ("%s %s %s\n", ok ? "ok" : "not ok", id, ok ? "" : seen); }

int main (void) {
#if GTK_MAJOR_VERSION == 4
  gtk_init ();
#else
  gtk_init (NULL, NULL);
#endif
  GError *error = NULL;
  GtkBuilder *builder = gtk_builder_new ();
  int ok = gtk_builder_add_from_string (builder,
    "<interface><object class=\"ProbeOwn\" id=\"own\"><signal name=\"clicked\" handler=\"probe_clicked\"/></object></interface>", -1, &error);
#if GTK_MAJOR_VERSION == 3
  if (ok) gtk_builder_connect_signals (builder, NULL);
#endif
  check ("builder:ui-loads", ok, ok ? "" : error->message);
  GObject *own = ok ? OBJECT_ID (builder, "own") : NULL;
  check ("builder:own-type", own && g_type_from_name ("ProbeOwn") && PROBE_IS_OWN (own), "not made");
  if (own) g_signal_emit_by_name (own, "clicked");
  check ("builder:handler", clicks == 1, "not called");

  g_type_ensure (PROBE_TYPE_BOXED);
  ProbeBoxed *boxed = g_object_new (PROBE_TYPE_BOXED, NULL);
  if (boxed->inner) g_signal_emit_by_name (boxed->inner, "clicked");
  check ("builder:template-callback", templated == 1, "not called");

  GModule *self = g_module_open (NULL, 0);
  gpointer at = NULL;
  check ("builder:module-self", self != NULL, g_module_error () ? g_module_error () : "");
  check ("builder:module-symbol", self && g_module_symbol (self, "probe_clicked", &at) && at == (gpointer) probe_clicked, "not found");
  puts ("end");
  fflush (stdout);
  return 0;
}
