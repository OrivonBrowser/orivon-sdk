/* Every protocol error of the surface protocols: each on a connection of its own, which must end with that interface and
   code, while another connection goes on. */
#include "wl.h"

static Conn *keep;

static void expect (const char *id, Conn *c, const char *interface, uint32_t code) {
  wl_display_flush (c->d);
  for (int i = 0; i < 6 && !wl_display_get_error (c->d); i++) { if (wl_display_roundtrip (c->d) < 0) break; }
  const struct wl_interface *got = NULL; uint32_t oid = 0, was = 0;
  if (wl_display_get_error (c->d) == EPROTO) was = wl_display_get_protocol_error (c->d, &got, &oid);
  check (id, got && !strcmp (got->name, interface) && was == code, "error %d: %s code %u, wanted %s %u", wl_display_get_error (c->d), got ? got->name : "-", was, interface, code);
  wl_display_disconnect (c->d);
  if (wl_display_roundtrip (keep->d) < 0) { printf ("not ok %s.other_client_lives\n", id); exit (1); }
}

typedef struct { Conn *c; struct wl_surface *s; } S;
static S fresh (void) { S s; s.c = connect_display (); s.s = wl_compositor_create_surface (s.c->comp); return s; }
static struct wl_shm_pool *pool_of (Conn *c, size_t size) {
  int fd = memfd_create ("e", MFD_CLOEXEC); if (ftruncate (fd, size) < 0) exit (1);
  struct wl_shm_pool *p = wl_shm_create_pool (c->shm, fd, size); close (fd); return p;
}

int main (void) {
  keep = connect_display ();
  S s;
#define SURF(id, code, stmt) s = fresh (); stmt; expect (id, s.c, "wl_surface", code)
  SURF ("wl_surface.error.invalid_scale.zero", 0, wl_surface_set_buffer_scale (s.s, 0));
  SURF ("wl_surface.error.invalid_scale.negative", 0, wl_surface_set_buffer_scale (s.s, -1));
  SURF ("wl_surface.error.invalid_transform.eight", 1, wl_surface_set_buffer_transform (s.s, 8));
  SURF ("wl_surface.error.invalid_transform.negative", 1, wl_surface_set_buffer_transform (s.s, -1));
  /* A surface with no role yet may become the cursor, whose sizes are let through: the error is a window's. */
  s = fresh (); Win *sized = window_of (s.c, 0); Buf *odd = buffer_of (s.c, 101, 100, WL_SHM_FORMAT_XRGB8888, 0); wl_surface_set_buffer_scale (sized->s, 2); put (sized->s, odd);
  expect ("wl_surface.error.invalid_size", s.c, "wl_surface", 2);
  s = fresh (); Buf *a = buffer_of (s.c, 10, 10, WL_SHM_FORMAT_XRGB8888, 0); wl_surface_attach (s.s, a->b, 1, 0);
  if (wl_proxy_get_version ((struct wl_proxy *) s.s) >= 5) expect ("wl_surface.error.invalid_offset", s.c, "wl_surface", 3);
  Win *w; s = fresh (); w = window_of (s.c, 0); wl_surface_destroy (w->s);
  expect ("wl_surface.error.defunct_role_object", s.c, "wl_surface", 4);

#define SHM(id, iface, code, stmt) s = fresh (); stmt; expect (id, s.c, iface, code)
  SHM ("wl_shm.error.invalid_format", "wl_shm_pool", 0, wl_shm_pool_create_buffer (pool_of (s.c, 4096), 0, 4, 4, 16, 0x12345678));
  SHM ("wl_shm.error.invalid_stride.short", "wl_shm_pool", 1, wl_shm_pool_create_buffer (pool_of (s.c, 4096), 0, 8, 8, 16, 0));
  SHM ("wl_shm.error.invalid_stride.zero_width", "wl_shm_pool", 1, wl_shm_pool_create_buffer (pool_of (s.c, 4096), 0, 0, 8, 32, 0));
  SHM ("wl_shm.error.invalid_stride.negative_offset", "wl_shm_pool", 1, wl_shm_pool_create_buffer (pool_of (s.c, 4096), -4, 4, 4, 16, 0));
  SHM ("wl_shm.error.invalid_stride.beyond_pool", "wl_shm_pool", 1, wl_shm_pool_create_buffer (pool_of (s.c, 4096), 4, 32, 32, 128, 0));
  SHM ("wl_shm.error.invalid_stride.overflow", "wl_shm_pool", 1, wl_shm_pool_create_buffer (pool_of (s.c, 4096), 0, 4, 0x7fffffff, 0x7ffffff0, 0));
  s = fresh (); int zfd = memfd_create ("z", 0); wl_shm_create_pool (s.c->shm, zfd, 0); expect ("wl_shm.error.invalid_stride.pool_of_nothing", s.c, "wl_shm", 1);
  s = fresh (); int p[2]; if (pipe (p)) return 1; wl_shm_create_pool (s.c->shm, p[0], 4096); expect ("wl_shm.error.invalid_fd.pipe", s.c, "wl_shm", 2);
  s = fresh (); wl_shm_pool_resize (pool_of (s.c, 4096), 1024); expect ("wl_shm_pool.error.resize_smaller", s.c, "wl_shm_pool", 2);

  struct wl_surface *k;
#define SUB(id, iface, code, stmt) s = fresh (); k = wl_compositor_create_surface (s.c->comp); stmt; expect (id, s.c, iface, code)
  SUB ("wl_subcompositor.error.bad_surface.has_role", "wl_subcompositor", 0, (wl_subcompositor_get_subsurface (s.c->sub, s.s, k), wl_subcompositor_get_subsurface (s.c->sub, s.s, k)));
  s = fresh (); w = window_of (s.c, 0); k = wl_compositor_create_surface (s.c->comp); wl_subcompositor_get_subsurface (s.c->sub, w->s, k); expect ("wl_subcompositor.error.bad_surface.toplevel", s.c, "wl_subcompositor", 0);
  SUB ("wl_subcompositor.error.bad_parent.self", "wl_subcompositor", 1, wl_subcompositor_get_subsurface (s.c->sub, s.s, s.s));
  SUB ("wl_subcompositor.error.bad_parent.loop", "wl_subcompositor", 1, (wl_subcompositor_get_subsurface (s.c->sub, s.s, k), wl_subcompositor_get_subsurface (s.c->sub, k, s.s)));
  SUB ("wl_subsurface.error.bad_surface.not_sibling", "wl_subsurface", 0, wl_subsurface_place_above (wl_subcompositor_get_subsurface (s.c->sub, s.s, k), wl_compositor_create_surface (s.c->comp)));
  SUB ("wl_subsurface.error.bad_surface.itself", "wl_subsurface", 0, wl_subsurface_place_below (wl_subcompositor_get_subsurface (s.c->sub, s.s, k), s.s));

  /* libwayland names wl_display's no_memory by errno ENOMEM, not by a protocol error. */
  { s = fresh (); Buf *huge = buffer_of (s.c, 4096, 4096, WL_SHM_FORMAT_XRGB8888, 0);
    for (int i = 0; i < 9; i++) put (wl_compositor_create_surface (s.c->comp), huge);
    for (int i = 0; i < 4 && !wl_display_get_error (s.c->d); i++) wl_display_roundtrip (s.c->d);
    check ("wl_display.error.no_memory", wl_display_get_error (s.c->d) == ENOMEM, "error %d", wl_display_get_error (s.c->d));
    wl_display_disconnect (s.c->d); check ("wl_display.error.no_memory.other_client_lives", wl_display_roundtrip (keep->d) >= 0, "lost"); }
#define VP(id, iface, code, stmt) s = fresh (); struct wp_viewport *v##__LINE__ = wp_viewporter_get_viewport (s.c->vp, s.s); stmt; expect (id, s.c, iface, code)
  { s = fresh (); wp_viewporter_get_viewport (s.c->vp, s.s); wp_viewporter_get_viewport (s.c->vp, s.s); expect ("wp_viewporter.error.viewport_exists", s.c, "wp_viewporter", 0); }
#define F(x) wl_fixed_from_int (x)
  { s = fresh (); wp_viewport_set_source (wp_viewporter_get_viewport (s.c->vp, s.s), F (-1), F (0), F (4), F (4)); expect ("wp_viewport.error.bad_value.source_negative", s.c, "wp_viewport", 0); }
  { s = fresh (); wp_viewport_set_source (wp_viewporter_get_viewport (s.c->vp, s.s), F (0), F (0), F (0), F (4)); expect ("wp_viewport.error.bad_value.source_empty", s.c, "wp_viewport", 0); }
  { s = fresh (); wp_viewport_set_destination (wp_viewporter_get_viewport (s.c->vp, s.s), 0, 4); expect ("wp_viewport.error.bad_value.destination_zero", s.c, "wp_viewport", 0); }
  { s = fresh (); wp_viewport_set_destination (wp_viewporter_get_viewport (s.c->vp, s.s), -2, -2); expect ("wp_viewport.error.bad_value.destination_negative", s.c, "wp_viewport", 0); }
  { s = fresh (); Buf *b = buffer_of (s.c, 20, 20, 1, 0); struct wp_viewport *v = wp_viewporter_get_viewport (s.c->vp, s.s);
    wp_viewport_set_source (v, F (0), F (0), wl_fixed_from_double (4.5), F (4)); put (s.s, b); expect ("wp_viewport.error.bad_size", s.c, "wp_viewport", 1); }
  { s = fresh (); Buf *b = buffer_of (s.c, 20, 20, 1, 0); struct wp_viewport *v = wp_viewporter_get_viewport (s.c->vp, s.s);
    wp_viewport_set_source (v, F (10), F (10), F (11), F (4)); put (s.s, b); expect ("wp_viewport.error.out_of_buffer", s.c, "wp_viewport", 2); }
  { s = fresh (); struct wp_viewport *v = wp_viewporter_get_viewport (s.c->vp, s.s); wl_surface_destroy (s.s); wp_viewport_set_destination (v, 4, 4); expect ("wp_viewport.error.no_surface", s.c, "wp_viewport", 3); }
  if (keep->frac) { s = fresh (); wp_fractional_scale_manager_v1_get_fractional_scale (s.c->frac, s.s); wp_fractional_scale_manager_v1_get_fractional_scale (s.c->frac, s.s);
    expect ("wp_fractional_scale_manager_v1.error.fractional_scale_exists", s.c, "wp_fractional_scale_manager_v1", 0); }

  /* wl_display's own. */
  { Conn *c = connect_display (); wl_registry_bind (c->reg, 9999, &wl_compositor_interface, 1); expect ("wl_display.error.invalid_object.bind", c, "wl_registry", 0); }
  { Conn *c = connect_display (); unsigned name = 0, ver = 0; const char *at = strstr (c->globals, " wl_compositor:"); sscanf (at, " wl_compositor:%u:%u", &ver, &name);
    wl_proxy_marshal_flags ((struct wl_proxy *) c->reg, WL_REGISTRY_BIND, &wl_compositor_interface, ver, 0, name, "wl_compositor", ver + 1, NULL);
    expect ("wl_registry.bind.version_too_high", c, "wl_registry", 0); }
  /* The display's own bounds (docs/safety.md), which Linux has not: refused by a protocol error, the client alone. */
  { s = fresh (); struct wl_region *r = wl_compositor_create_region (s.c->comp); for (int i = 0; i < 300; i++) wl_region_add (r, i * 3, i * 3, 2, 2);
    expect ("limit.wl_region.256_rectangles", s.c, "wl_region", 0); }
  { s = fresh (); for (int i = 0; i < 70; i++) frame_on (s.s); expect ("limit.wl_surface.64_uncommitted_frames", s.c, "wl_surface", 0); }
  wl_display_disconnect (keep->d);
  printf ("done errors\n");
  return 0;
}
