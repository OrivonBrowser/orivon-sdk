// What fingers, an input method, dead keys and a drag from one window to another do to a GTK program: a line for each. The
// same file for GTK 3 and GTK 4. The window: a text field, an area that takes gestures, a long list; `--two` opens a second.
#include <gtk/gtk.h>
#include <stdio.h>
#define say(...) (printf(__VA_ARGS__), putchar('\n'), fflush(stdout))
#if GTK_MAJOR_VERSION >= 4
#define ADD(w, g) gtk_widget_add_controller(w, GTK_EVENT_CONTROLLER(g))
#define G(kind, w) gtk_gesture_##kind##_new()
#else
#define ADD(w, g) (void)(g)
#define G(kind, w) gtk_gesture_##kind##_new(w)
#endif
static void swipe(GtkGestureSwipe *g, double x, double y, gpointer d) { say("swipe %s", x > 100 ? "right" : x < -100 ? "left" : y > 100 ? "down" : y < -100 ? "up" : "slow"); }
static void held(GtkGestureLongPress *g, double x, double y, gpointer d) { say("held %.0f %.0f", x, y); }
static void tap(GtkGesture *g, int n, double x, double y, gpointer d) { say("tap %d", n); }
static double scale, angle;
static void zoom(GtkGestureZoom *g, double s, gpointer d) { scale = s; }
static void zoomed(GtkGesture *g, GdkEventSequence *s, gpointer d) { say("zoom %s", scale > 1.2 ? "in" : scale < .8 ? "out" : "none"); }
static void turn(GtkGestureRotate *g, double a, double delta, gpointer d) { angle = delta; }
static void turned(GtkGesture *g, GdkEventSequence *s, gpointer d) { say("rotate %s", angle > .3 ? "clockwise" : "none"); }
static void text(GtkEditable *e, gpointer d) { say("text [%s]", gtk_editable_get_chars(e, 0, -1)); }
static void moved(GtkAdjustment *a, gpointer d) { static double last; double v = gtk_adjustment_get_value(a); if (v != last) say("scroll %.0f", v); last = v; }
#if GTK_MAJOR_VERSION >= 4
static GdkContentProvider *give(GtkDragSource *s, double x, double y, gpointer d) { say("drag begins"); return gdk_content_provider_new_typed(G_TYPE_STRING, "carried"); }
static gboolean taken(GtkDropTarget *t, const GValue *v, double x, double y, gpointer d) { say("dropped %s", g_value_get_string(v)); return TRUE; }
static void preedit(GtkText *t, const char *s, gpointer d) { say("preedit [%s]", s); }
#else
static void give(GtkWidget *w, GdkDragContext *c, GtkSelectionData *s, guint i, guint t, gpointer d) { gtk_selection_data_set_text(s, "carried", -1); }
static void begins(GtkWidget *w, GdkDragContext *c, gpointer d) { say("drag begins"); }
static void taken(GtkWidget *w, GdkDragContext *c, int x, int y, GtkSelectionData *s, guint i, guint t, gpointer d) { say("dropped %s", gtk_selection_data_get_text(s)); }
static void preedit(GtkEntry *t, const char *s, gpointer d) { say("preedit [%s]", s); }
#endif
static GtkWidget *source(void) {
  GtkWidget *w = gtk_label_new("drag me");
#if GTK_MAJOR_VERSION >= 4
  GtkDragSource *s = gtk_drag_source_new(); g_signal_connect(s, "prepare", G_CALLBACK(give), 0); ADD(w, s);
#else
  GtkWidget *box = gtk_event_box_new(); gtk_container_add(GTK_CONTAINER(box), w); w = box;
  gtk_drag_source_set(w, GDK_BUTTON1_MASK, 0, 0, GDK_ACTION_COPY); gtk_drag_source_add_text_targets(w);
  g_signal_connect(w, "drag-data-get", G_CALLBACK(give), 0); g_signal_connect(w, "drag-begin", G_CALLBACK(begins), 0);
#endif
  gtk_widget_set_size_request(w, 200, 60); return w;
}
static void target(GtkWidget *w) {
#if GTK_MAJOR_VERSION >= 4
  GtkDropTarget *t = gtk_drop_target_new(G_TYPE_STRING, GDK_ACTION_COPY); g_signal_connect(t, "drop", G_CALLBACK(taken), 0); ADD(w, t);
#else
  gtk_drag_dest_set(w, GTK_DEST_DEFAULT_ALL, 0, 0, GDK_ACTION_COPY); gtk_drag_dest_add_text_targets(w); g_signal_connect(w, "drag-data-received", G_CALLBACK(taken), 0);
#endif
}
static void put(GtkWidget *grid, GtkWidget *w, int x, int y, int width, int height) { gtk_widget_set_size_request(w, width, height); gtk_fixed_put(GTK_FIXED(grid), w, x, y); }
static gboolean ready(gpointer d) { say("ready"); return FALSE; }
static void open_(GtkApplication *app, gpointer two) {
  GtkWidget *w = gtk_application_window_new(app), *f = gtk_fixed_new(), *e = gtk_entry_new(), *a = gtk_drawing_area_new(), *s;
  gtk_window_set_default_size(GTK_WINDOW(w), 800, 600);
  g_signal_connect(e, "changed", G_CALLBACK(text), 0); put(f, e, 10, 10, 300, 34);
#if GTK_MAJOR_VERSION >= 4
  gtk_window_set_child(GTK_WINDOW(w), f); s = gtk_scrolled_window_new();
  g_signal_connect(gtk_editable_get_delegate(GTK_EDITABLE(e)), "preedit-changed", G_CALLBACK(preedit), 0);
#else
  gtk_container_add(GTK_CONTAINER(w), f); s = gtk_scrolled_window_new(0, 0); gtk_widget_add_events(a, GDK_ALL_EVENTS_MASK);
  g_signal_connect(e, "preedit-changed", G_CALLBACK(preedit), 0);
#endif
  put(f, a, 10, 60, 380, 380); put(f, source(), 10, 460, 200, 60);
  GtkGesture *g[] = { G(swipe, a), G(long_press, a), G(zoom, a), G(rotate, a),
#if GTK_MAJOR_VERSION >= 4
    gtk_gesture_click_new()
#else
    gtk_gesture_multi_press_new(a)
#endif
  };
  for (int i = 0; i < 5; i++) { gtk_event_controller_set_propagation_phase(GTK_EVENT_CONTROLLER(g[i]), GTK_PHASE_BUBBLE); ADD(a, g[i]); }
  g_signal_connect(g[0], "swipe", G_CALLBACK(swipe), 0); g_signal_connect(g[1], "pressed", G_CALLBACK(held), 0);
  g_signal_connect(g[2], "scale-changed", G_CALLBACK(zoom), 0); g_signal_connect(g[2], "end", G_CALLBACK(zoomed), 0);
  g_signal_connect(g[3], "angle-changed", G_CALLBACK(turn), 0); g_signal_connect(g[3], "end", G_CALLBACK(turned), 0);
  g_signal_connect(g[4], "released", G_CALLBACK(tap), 0);
  GString *long_ = g_string_new(0); for (int i = 0; i < 400; i++) g_string_append_printf(long_, "line %d\n", i);
  GtkWidget *l = gtk_label_new(long_->str);
#if GTK_MAJOR_VERSION >= 4
  gtk_scrolled_window_set_child(GTK_SCROLLED_WINDOW(s), l);
#else
  gtk_container_add(GTK_CONTAINER(s), l);
#endif
  gtk_scrolled_window_set_kinetic_scrolling(GTK_SCROLLED_WINDOW(s), TRUE);
  g_signal_connect(gtk_scrolled_window_get_vadjustment(GTK_SCROLLED_WINDOW(s)), "value-changed", G_CALLBACK(moved), 0); put(f, s, 410, 60, 370, 500);
  if (two) {
    GtkWidget *w2 = gtk_application_window_new(app), *b = gtk_label_new("drop here");
    gtk_window_set_title(GTK_WINDOW(w2), "second"); gtk_window_set_default_size(GTK_WINDOW(w2), 240, 160); target(w2);
#if GTK_MAJOR_VERSION >= 4
    gtk_window_set_child(GTK_WINDOW(w2), b); gtk_window_present(GTK_WINDOW(w)); gtk_window_present(GTK_WINDOW(w2));
#else
    gtk_container_add(GTK_CONTAINER(w2), b); gtk_widget_show_all(w); gtk_widget_show_all(w2);
#endif
  } else {
#if GTK_MAJOR_VERSION >= 4
    gtk_window_present(GTK_WINDOW(w));
#else
    gtk_widget_show_all(w);
#endif
  }
  g_timeout_add(1500, ready, 0);
}
int main(int c, char **v) {
  gboolean two = c > 1; GtkApplication *a = gtk_application_new("org.example.Hands", G_APPLICATION_NON_UNIQUE);
  g_signal_connect(a, "activate", G_CALLBACK(open_), GINT_TO_POINTER(two)); return g_application_run(G_APPLICATION(a), 1, v);
}
