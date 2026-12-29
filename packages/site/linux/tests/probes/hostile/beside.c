/* beside <shm|gl|gtk>: a well-behaved program with a window, which says "alive <kind> N" once a second and every key and
   press it is given. It runs beside the floods and must go on. Built for this machine and for the page from the same source. */
#define _GNU_SOURCE
#include "window.h"
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <gtk/gtk.h>
#include <poll.h>
#include <time.h>
#include <wayland-egl.h>

static const char *kind;
static int frames, beats;
static int64_t now_ms (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec * 1000LL + t.tv_nsec / 1000000; }
static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0x204060); rect (p, w, h, (frames * 7) % w, 0, 40, h, 0xffffff); }

static void kk (void *d, struct wl_keyboard *k, uint32_t f, int32_t fd, uint32_t n) { close (fd); }
static void ke (void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *sf, struct wl_array *a) {}
static void kl (void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *sf) {}
static void kkey (void *d, struct wl_keyboard *k, uint32_t s, uint32_t t, uint32_t code, uint32_t state) { if (state) printf ("key %s %u\n", kind, code); }
static void kmod (void *d, struct wl_keyboard *k, uint32_t s, uint32_t a, uint32_t b, uint32_t c, uint32_t g) {}
static void krep (void *d, struct wl_keyboard *k, int32_t r, int32_t dl) {}
static const struct wl_keyboard_listener keys = { kk, ke, kl, kkey, kmod, krep };
static void pe (void *d, struct wl_pointer *p, uint32_t s, struct wl_surface *sf, wl_fixed_t x, wl_fixed_t y) {}
static void pl (void *d, struct wl_pointer *p, uint32_t s, struct wl_surface *sf) {}
static void pm (void *d, struct wl_pointer *p, uint32_t t, wl_fixed_t x, wl_fixed_t y) {}
static void pb (void *d, struct wl_pointer *p, uint32_t s, uint32_t t, uint32_t b, uint32_t st) { if (st) printf ("click %s\n", kind); }
static void pa (void *d, struct wl_pointer *p, uint32_t t, uint32_t a, wl_fixed_t v) {}
static void pf (void *d, struct wl_pointer *p) {}
static void ps (void *d, struct wl_pointer *p, uint32_t s) {}
static void pst (void *d, struct wl_pointer *p, uint32_t t, uint32_t a) {}
static void pd (void *d, struct wl_pointer *p, uint32_t a, int32_t v) {}
static const struct wl_pointer_listener pointer = { pe, pl, pm, pb, pa, pf, ps, pst, pd };

static void listen_input (struct wl_seat *s) {
  wl_keyboard_add_listener (wl_seat_get_keyboard (s), &keys, NULL);
  wl_pointer_add_listener (wl_seat_get_pointer (s), &pointer, NULL);
}
static void frame_done (void *d, struct wl_callback *cb, uint32_t time);
static const struct wl_callback_listener frame_listener = { frame_done };
static void ask_frame (void) { wl_callback_add_listener (wl_surface_frame (surface), &frame_listener, NULL); }
static void frame_done (void *d, struct wl_callback *cb, uint32_t time) { wl_callback_destroy (cb); frames++; ask_frame (); redraw (); }

/* The loop of the two wayland kinds: frames drive the drawing, and a timer says that it is alive. */
static void run_wayland (void (*paint_gl) (void)) {
  int64_t next = now_ms () + 1000;
  while (running) {
    while (wl_display_prepare_read (display)) wl_display_dispatch_pending (display);
    wl_display_flush (display);
    struct pollfd p = { wl_display_get_fd (display), POLLIN, 0 };
    if (poll (&p, 1, paint_gl ? 16 : 100) > 0) wl_display_read_events (display); else wl_display_cancel_read (display);
    if (wl_display_dispatch_pending (display) < 0) { printf ("died %s: the connection ended\n", kind); return; }
    if (paint_gl) { paint_gl (); frames++; }
    if (now_ms () >= next) { next += 1000; printf ("alive %s %d beat %d\n", kind, frames, ++beats); }
  }
}

static EGLDisplay egl; static EGLSurface esurface;
static void paint_gl (void) {
  glClearColor ((frames % 100) / 100.f, 0.5f, 0.2f, 1); glClear (GL_COLOR_BUFFER_BIT);
  if (!eglSwapBuffers (egl, esurface)) { printf ("died gl: swap failed 0x%x\n", eglGetError ()); running = 0; }
}
static void open_gl (void) {
  egl = eglGetDisplay ((EGLNativeDisplayType) display);
  EGLint want[] = { EGL_RED_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE }, ctx[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE }, n = 0;
  EGLConfig config;
  if (!eglInitialize (egl, NULL, NULL) || !eglChooseConfig (egl, want, &config, 1, &n) || !n) { printf ("died gl: no EGL 0x%x\n", eglGetError ()); exit (1); }
  EGLContext context = eglCreateContext (egl, config, EGL_NO_CONTEXT, ctx);
  esurface = eglCreateWindowSurface (egl, config, (EGLNativeWindowType) wl_egl_window_create (surface, 300, 200), NULL);
  if (!eglMakeCurrent (egl, esurface, esurface, context)) { printf ("died gl: make current 0x%x\n", eglGetError ()); exit (1); }
  eglSwapInterval (egl, 0);
}

static gboolean tick (gpointer label) { char s[64]; snprintf (s, sizeof s, "tick %d", ++beats); gtk_label_set_text (label, s); printf ("alive gtk %d\n", beats); return TRUE; }
static void clicked (GtkButton *b, gpointer d) { printf ("click gtk\n"); }
static void typed (GtkEditable *e, gpointer d) { printf ("text gtk %s\n", gtk_entry_get_text (GTK_ENTRY (e))); }
static int run_gtk (void) {
  gtk_init (NULL, NULL);
  GtkWidget *w = gtk_window_new (GTK_WINDOW_TOPLEVEL), *box = gtk_box_new (GTK_ORIENTATION_VERTICAL, 4), *label = gtk_label_new ("tick 0"), *button = gtk_button_new_with_label ("press"), *entry = gtk_entry_new ();
  gtk_window_set_title (GTK_WINDOW (w), "gtk");
  gtk_window_set_default_size (GTK_WINDOW (w), 300, 160);
  gtk_box_pack_start (GTK_BOX (box), label, TRUE, TRUE, 0); gtk_box_pack_start (GTK_BOX (box), entry, FALSE, FALSE, 0); gtk_box_pack_start (GTK_BOX (box), button, FALSE, FALSE, 0);
  gtk_container_add (GTK_CONTAINER (w), box);
  g_signal_connect (button, "clicked", G_CALLBACK (clicked), NULL);
  g_signal_connect (entry, "changed", G_CALLBACK (typed), NULL);
  g_signal_connect (w, "destroy", G_CALLBACK (gtk_main_quit), NULL);
  gtk_widget_show_all (w);
  g_timeout_add (1000, tick, label);
  gtk_main ();
  return 0;
}

int main (int argc, char **argv) {
  kind = argc > 1 ? argv[1] : "shm";
  setvbuf (stdout, NULL, _IOLBF, 0);
  if (!strcmp (kind, "gtk")) return run_gtk ();
  width = 300; height = 200;
  int gl = !strcmp (kind, "gl");
  if (!gl) { open_window (kind); xdg_toplevel_unset_maximized (toplevel); }
  else {
    display = wl_display_connect (NULL);
    struct wl_registry *r = wl_display_get_registry (display);
    wl_registry_add_listener (r, &registry_listener, NULL); wl_display_roundtrip (display);
    surface = wl_compositor_create_surface (compositor);
    xsurface = xdg_wm_base_get_xdg_surface (wm, surface); xdg_surface_add_listener (xsurface, &surface_listener, NULL);
    toplevel = xdg_surface_get_toplevel (xsurface); xdg_toplevel_add_listener (toplevel, &top_listener, NULL);
    xdg_toplevel_set_title (toplevel, "gl"); wl_surface_commit (surface);
  }
  if (seat) listen_input (seat);
  wl_display_roundtrip (display);
  if (gl) open_gl (); else ask_frame ();
  run_wayland (gl ? paint_gl : NULL);
  return 0;
}
