/* child-first.c: a dialog that draws before the window it is a dialog of. xdg_toplevel.set_parent is sent while neither
   is mapped, as GTK does for a window shown in the same turn as its parent; the dialog's buffer comes first. On Weston the
   dialog is above its parent. Red is the parent, green the dialog. Built with tests/run/clients/window.h. */
#include "window.h"
static void draw (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0xffc02020); }
static void green (uint32_t *p, int w, int h) { rect (p, w, h, 0, 0, w, h, 0xff20c020); }
static struct wl_surface *child; static struct xdg_surface *child_x; static struct xdg_toplevel *child_top;
static uint32_t parent_serial;
static void parent_configure (void *data, struct xdg_surface *s, uint32_t serial) { parent_serial = serial; }
static const struct xdg_surface_listener parent_listener = { parent_configure };
static void child_configure (void *data, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure (s, serial); show (child, 300, 200, green); configured = 1; }
static const struct xdg_surface_listener child_listener = { child_configure };

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  display = wl_display_connect (NULL);
  if (!display) return 1;
  struct wl_registry *registry = wl_display_get_registry (display);
  wl_registry_add_listener (registry, &registry_listener, NULL);
  wl_display_roundtrip (display);
  surface = wl_compositor_create_surface (compositor); xsurface = xdg_wm_base_get_xdg_surface (wm, surface);
  xdg_surface_add_listener (xsurface, &parent_listener, NULL);
  toplevel = xdg_surface_get_toplevel (xsurface); xdg_toplevel_set_title (toplevel, "parent"); xdg_toplevel_set_maximized (toplevel);
  wl_surface_commit (surface);
  child = wl_compositor_create_surface (compositor); child_x = xdg_wm_base_get_xdg_surface (wm, child);
  xdg_surface_add_listener (child_x, &child_listener, NULL);
  child_top = xdg_surface_get_toplevel (child_x); xdg_toplevel_set_title (child_top, "dialog"); xdg_toplevel_set_parent (child_top, toplevel);
  wl_surface_commit (child);
  while (!configured || !parent_serial) if (wl_display_dispatch (display) < 0) return 1;
  wl_display_roundtrip (display);
  xdg_surface_ack_configure (xsurface, parent_serial); show (surface, 800, 600, draw);
  printf ("ok child-first drawn\n");
  while (wl_display_dispatch (display) >= 0) ;
  return 0;
}
