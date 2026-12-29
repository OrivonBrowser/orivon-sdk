/* The requests that end a global's object, and what xdg-output says below version 3 (its own done). */
#include "wl.h"
#include "viewporter-client-protocol.h"
#include "presentation-time-client-protocol.h"
#include "fractional-scale-v1-client-protocol.h"
#include "single-pixel-buffer-v1-client-protocol.h"
#include "xdg-output-unstable-v1-client-protocol.h"

static uint32_t names[8], versions[8];
static const char *wanted[] = { "wl_subcompositor", "wp_viewporter", "wp_presentation", "wp_fractional_scale_manager_v1", "wp_single_pixel_buffer_manager_v1", "zxdg_output_manager_v1", "wl_output", "wl_shm" };
static void g (void *d, struct wl_registry *r, uint32_t name, const char *i, uint32_t v) { for (int k = 0; k < 8; k++) if (!strcmp (i, wanted[k]) && !names[k]) { names[k] = name; versions[k] = v; } }
static void gr (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener reg = { g, gr };

static int done, described;
static void pos (void *d, struct zxdg_output_v1 *o, int32_t x, int32_t y) {}
static void size (void *d, struct zxdg_output_v1 *o, int32_t w, int32_t h) {}
static void od (void *d, struct zxdg_output_v1 *o) { done++; }
static void on (void *d, struct zxdg_output_v1 *o, const char *n) {}
static void ods (void *d, struct zxdg_output_v1 *o, const char *n) { described++; }
static const struct zxdg_output_v1_listener out = { pos, size, od, on, ods };

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  struct wl_display *d = wl_display_connect (NULL);
  struct wl_registry *r = wl_display_get_registry (d);
  wl_registry_add_listener (r, &reg, NULL); wl_display_roundtrip (d);
  const struct wl_interface *types[] = { &wl_subcompositor_interface, &wp_viewporter_interface, &wp_presentation_interface, &wp_fractional_scale_manager_v1_interface, &wp_single_pixel_buffer_manager_v1_interface };
  void *p[5];
  for (int k = 0; k < 5; k++) p[k] = names[k] ? wl_registry_bind (r, names[k], types[k], 1) : NULL;
  if (p[0]) wl_subcompositor_destroy (p[0]);
  if (p[1]) wp_viewporter_destroy (p[1]);
  if (p[2]) wp_presentation_destroy (p[2]);
  if (p[3]) wp_fractional_scale_manager_v1_destroy (p[3]);
  if (p[4]) wp_single_pixel_buffer_manager_v1_destroy (p[4]);
  check ("core.destroy.managers", wl_display_roundtrip (d) >= 0, "error %d", wl_display_get_error (d));
  struct zxdg_output_manager_v1 *m = wl_registry_bind (r, names[5], &zxdg_output_manager_v1_interface, 2);
  struct wl_output *o = wl_registry_bind (r, names[6], &wl_output_interface, 2);
  struct zxdg_output_v1 *x = zxdg_output_manager_v1_get_xdg_output (m, o);
  zxdg_output_v1_add_listener (x, &out, NULL); wl_display_roundtrip (d);
  /* The description is optional: Weston sends none. */
  check ("core.xdg_output.done", done == 1, "done %d, description %d", done, described);
  zxdg_output_v1_destroy (x); zxdg_output_manager_v1_destroy (m);
  check ("core.destroy.xdg_output", wl_display_roundtrip (d) >= 0, "error %d", wl_display_get_error (d));
#ifdef WL_SHM_RELEASE_SINCE_VERSION
  if (versions[7] >= 2) { struct wl_shm *s = wl_registry_bind (r, names[7], &wl_shm_interface, 2); wl_shm_release (s); check ("core.shm.release", wl_display_roundtrip (d) >= 0, "error %d", wl_display_get_error (d)); }
#endif
  printf ("done destroys\n");
  return 0;
}
