/* What the surface protocols answer: events, frame callbacks, buffer release, subsurface caching, presentation. */
#include "wl.h"

static void sync_done (void *d, struct wl_callback *cb, uint32_t s) { *(int *) d += 1; wl_callback_destroy (cb); }
static const struct wl_callback_listener sync_l = { sync_done };

typedef struct { int geometry, mode, done, scale, name, desc, mw, mh, flags, s; } Out;
static void o_geo (void *d, struct wl_output *o, int32_t x, int32_t y, int32_t pw, int32_t ph, int32_t sp, const char *mk, const char *md, int32_t tr) { ((Out *) d)->geometry++; }
static void o_mode (void *d, struct wl_output *o, uint32_t fl, int32_t w, int32_t h, int32_t r) { Out *u = d; u->mode++; u->mw = w; u->mh = h; u->flags = fl; }
static void o_done (void *d, struct wl_output *o) { ((Out *) d)->done++; }
static void o_scale (void *d, struct wl_output *o, int32_t f) { ((Out *) d)->scale++; ((Out *) d)->s = f; }
static void o_name (void *d, struct wl_output *o, const char *n) { ((Out *) d)->name++; }
static void o_desc (void *d, struct wl_output *o, const char *n) { ((Out *) d)->desc++; }
static const struct wl_output_listener o_l = { o_geo, o_mode, o_done, o_scale, o_name, o_desc };

typedef struct { int pos, size, done, name, desc, w, h; } XOut;
static void x_pos (void *d, struct zxdg_output_v1 *o, int32_t x, int32_t y) { ((XOut *) d)->pos++; }
static void x_size (void *d, struct zxdg_output_v1 *o, int32_t w, int32_t h) { XOut *u = d; u->size++; u->w = w; u->h = h; }
static void x_done (void *d, struct zxdg_output_v1 *o) { ((XOut *) d)->done++; }
static void x_name (void *d, struct zxdg_output_v1 *o, const char *n) { ((XOut *) d)->name++; }
static void x_desc (void *d, struct zxdg_output_v1 *o, const char *n) { ((XOut *) d)->desc++; }
static const struct zxdg_output_v1_listener x_l = { x_pos, x_size, x_done, x_name, x_desc };

typedef struct { int presented, discarded, sync, flags; uint32_t refresh, nsec; uint64_t sec, seq; } Fb;
static void fb_sync (void *d, struct wp_presentation_feedback *f, struct wl_output *o) { ((Fb *) d)->sync++; }
static void fb_presented (void *d, struct wp_presentation_feedback *f, uint32_t hi, uint32_t lo, uint32_t ns, uint32_t refresh, uint32_t shi, uint32_t slo, uint32_t flags) {
  Fb *b = d; b->presented++; b->sec = (uint64_t) hi << 32 | lo; b->nsec = ns; b->refresh = refresh; b->seq = (uint64_t) shi << 32 | slo; b->flags = flags; }
static void fb_discarded (void *d, struct wp_presentation_feedback *f) { ((Fb *) d)->discarded++; }
static const struct wp_presentation_feedback_listener fb_l = { fb_sync, fb_presented, fb_discarded };
static Fb *feedback (Conn *c, struct wl_surface *s) { Fb *f = calloc (1, sizeof *f); wp_presentation_feedback_add_listener (wp_presentation_feedback (c->pres, s), &fb_l, f); return f; }

static uint32_t fscale;
static void f_scale (void *d, struct wp_fractional_scale_v1 *f, uint32_t s) { fscale = s; }
static const struct wp_fractional_scale_v1_listener frac_l = { f_scale };

int main (void) {
  Conn *c = connect_display ();
  const char *need[] = { "wl_compositor", "wl_subcompositor", "wl_shm", "wl_output", "wp_viewporter", "wp_presentation",
    "wp_fractional_scale_manager_v1", "wp_single_pixel_buffer_manager_v1", "zwp_idle_inhibit_manager_v1", "zxdg_output_manager_v1" };
  printf ("globals%s\n", c->globals);
  for (int i = 0; i < 10; i++) { char id[128], want[64]; snprintf (id, sizeof id, "global.%s", need[i]); snprintf (want, sizeof want, " %s:", need[i]); check (id, strstr (c->globals, want) != NULL, "not advertised"); }

  /* wl_display.sync: one done each, and the id comes back through delete_id. */
  int dones = 0; uint32_t first = 0, again = 0;
  for (int i = 0; i < 3; i++) { struct wl_callback *cb = wl_display_sync (c->d); wl_callback_add_listener (cb, &sync_l, &dones); wl_display_roundtrip (c->d); }
  struct wl_callback *a = wl_display_sync (c->d); first = wl_proxy_get_id ((struct wl_proxy *) a); wl_callback_add_listener (a, &sync_l, &dones); wl_display_roundtrip (c->d); wl_display_roundtrip (c->d);
  struct wl_callback *b = wl_display_sync (c->d); again = wl_proxy_get_id ((struct wl_proxy *) b); wl_callback_add_listener (b, &sync_l, &dones); wl_display_roundtrip (c->d);
  check ("wl_display.request.sync", dones == 5, "%d done of 5", dones);
  check ("wl_display.event.delete_id", again == first || again < first + 3, "ids not reused: %u then %u", first, again);

  check ("wl_shm.enum.format.argb8888+xrgb8888", c->nformats >= 2, "%d formats", c->nformats);
  printf ("formats"); for (int i = 0; i < c->nformats; i++) printf (" %08x", c->formats[i]); printf ("\n");

  Out o = { 0 };
  unsigned oname = 0, over = 0; const char *found = strstr (c->globals, " wl_output:"); if (found) sscanf (found, " wl_output:%u:%u", &over, &oname);
  struct wl_output *out2 = wl_registry_bind (c->reg, oname, &wl_output_interface, over < 4 ? over : 4); wl_output_add_listener (out2, &o_l, &o); wl_display_roundtrip (c->d);
  check ("wl_output.event.geometry+mode+done+scale+name+description", o.geometry && o.mode && o.done && o.scale && o.name && o.desc, "geometry %d mode %d done %d scale %d name %d desc %d", o.geometry, o.mode, o.done, o.scale, o.name, o.desc);
  check ("wl_output.enum.mode.current", (o.flags & 1) == 1, "flags %d", o.flags);
  printf ("output %dx%d scale %d\n", o.mw, o.mh, o.s);
  XOut x = { 0 }; struct zxdg_output_v1 *xo = zxdg_output_manager_v1_get_xdg_output (c->xout, c->out); zxdg_output_v1_add_listener (xo, &x_l, &x); wl_display_roundtrip (c->d);
  check ("zxdg_output_v1.event.logical_position+logical_size+name", x.pos && x.size && x.name, "pos %d size %d name %d", x.pos, x.size, x.name);
  check ("zxdg_output_v1.logical_size", x.w > 0 && x.w * o.s >= o.mw && x.h * o.s >= o.mh, "%dx%d for mode %dx%d scale %d", x.w, x.h, o.mw, o.mh, o.s);

  /* Frame callbacks, buffer release, enter. */
  Win *w = window_of (c, 0);
  Buf *one = buffer_of (c, 200, 150, WL_SHM_FORMAT_XRGB8888, 0xff884422);
  Frame *f1 = frame_on (w->s), *f2 = frame_on (w->s);
  put (w->s, one); wait_for (c->d, &f2->done, 3000);
  check ("wl_surface.request.frame", f1->done == 1 && f2->done == 1, "done %d %d", f1->done, f2->done);
  check ("wl_surface.frame.order", f1->order < f2->order, "orders %d %d", f1->order, f2->order);
  wait_for (c->d, NULL, 300);
  check ("wl_surface.event.enter", w->entered >= 1, "entered %d", w->entered);
  check ("wl_surface.event.preferred_buffer_scale", w->pscale == o.s, "preferred %d, output %d", w->pscale, o.s);
  check ("wl_surface.event.preferred_buffer_transform", w->ptransform == 1, "preferred transform+1 = %d", w->ptransform);
  Frame *f3 = frame_on (w->s); wl_surface_commit (w->s); wait_for (c->d, &f3->done, 2000);
  check ("wl_surface.frame.without_damage", f3->done == 1, "done %d", f3->done);
  Frame *f4 = frame_on (w->s); wait_for (c->d, &f4->done, 300);
  check ("wl_surface.frame.without_commit", f4->done == 0, "fired without a commit");

  Buf *two = buffer_of (c, 200, 150, WL_SHM_FORMAT_XRGB8888, 0xff224488);
  int before = one->released;
  wl_surface_attach (w->s, two->b, 0, 0); wl_display_roundtrip (c->d); wait_for (c->d, NULL, 200);
  check ("wl_surface.attach.without_commit", two->released == 0, "released %d before commit", two->released);
  wl_surface_damage_buffer (w->s, 0, 0, 200, 150); wl_surface_commit (w->s); Frame *f5 = frame_on (w->s); wl_surface_commit (w->s); wait_for (c->d, &f5->done, 2000); wait_for (c->d, NULL, 200);
  check ("wl_buffer.event.release", two->released + one->released >= 1, "one %d two %d (was %d)", one->released, two->released, before);
  check ("wl_surface.request.damage_buffer", f4->done == 1, "earlier frame still waiting");

  /* The pool may go while its buffer lives; a pool grows. */
  Buf *three = buffer_of (c, 200, 150, WL_SHM_FORMAT_XRGB8888, 0xff00ff00);
  wl_shm_pool_destroy (three->pool); wl_display_roundtrip (c->d);
  put (w->s, three); Frame *f6 = frame_on (w->s); wl_surface_commit (w->s);
  check ("wl_shm_pool.request.destroy.buffer_lives", wait_for (c->d, &f6->done, 2000) > 0 && !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  Buf *g = buffer_of (c, 64, 64, WL_SHM_FORMAT_XRGB8888, 0xffffffff);
  if (ftruncate (g->fd, g->size * 4) == 0) {
    wl_shm_pool_resize (g->pool, g->size * 4);
    struct wl_buffer *far = wl_shm_pool_create_buffer (g->pool, g->size * 3, 64, 64, 256, WL_SHM_FORMAT_ARGB8888);
    wl_display_roundtrip (c->d);
    check ("wl_shm_pool.request.resize", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
    wl_buffer_destroy (far);
  }
  /* A buffer destroyed between attach and commit: no error. */
  Buf *gone = buffer_of (c, 32, 32, WL_SHM_FORMAT_XRGB8888, 0);
  struct wl_surface *bare = wl_compositor_create_surface (c->comp);
  wl_surface_attach (bare, gone->b, 0, 0); wl_buffer_destroy (gone->b); wl_surface_commit (bare); wl_display_roundtrip (c->d);
  check ("wl_buffer.destroy.before_commit", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));

  /* Unmapped surfaces get no frame; a null buffer unmaps, and it maps again after a configure. */
  Frame *nf = frame_on (bare); wl_surface_commit (bare); wait_for (c->d, &nf->done, 500);
  check ("wl_surface.frame.unmapped", nf->done == 0, "a surface with no role got a frame");
  w->configured = 0; wl_surface_attach (w->s, NULL, 0, 0); wl_surface_commit (w->s); wl_display_roundtrip (c->d); wait_for (c->d, NULL, 300);
  int left = w->left;
  check ("wl_surface.event.leave.unmapped", left >= 1, "no leave after a null buffer (%d)", left);
  wl_surface_commit (w->s); wait_for (c->d, &w->configured, 2000);
  check ("wl_surface.attach.null.map_again.configure", w->configured, "no configure");
  Frame *f7 = frame_on (w->s); put (w->s, one); wait_for (c->d, &f7->done, 2000);
  check ("wl_surface.attach.null.map_again", f7->done == 1, "no frame after remap");

  /* Subsurfaces: synchronized state waits for the parent, three deep; desynchronized does not. */
  struct wl_surface *s1 = wl_compositor_create_surface (c->comp), *s2 = wl_compositor_create_surface (c->comp), *s3 = wl_compositor_create_surface (c->comp);
  struct wl_subsurface *u1 = wl_subcompositor_get_subsurface (c->sub, s1, w->s), *u2 = wl_subcompositor_get_subsurface (c->sub, s2, s1), *u3 = wl_subcompositor_get_subsurface (c->sub, s3, s2);
  Buf *k1 = buffer_of (c, 40, 40, WL_SHM_FORMAT_XRGB8888, 1), *k2 = buffer_of (c, 30, 30, WL_SHM_FORMAT_XRGB8888, 2), *k3 = buffer_of (c, 20, 20, WL_SHM_FORMAT_XRGB8888, 3);
  put (s3, k3); put (s2, k2); put (s1, k1); wl_surface_commit (w->s); wait_for (c->d, NULL, 400);
  Frame *g1 = frame_on (s1), *g2 = frame_on (s2), *g3 = frame_on (s3);
  wl_surface_commit (s3); wl_surface_commit (s2); wl_surface_commit (s1); wait_for (c->d, NULL, 500);
  check ("wl_subsurface.sync.waits_for_parent", !g1->done && !g2->done && !g3->done, "done %d %d %d", g1->done, g2->done, g3->done);
  wl_surface_commit (w->s); wait_for (c->d, &g3->done, 2000); wait_for (c->d, NULL, 200);
  check ("wl_subsurface.sync.applied_with_parent.three_deep", g1->done && g2->done && g3->done, "done %d %d %d", g1->done, g2->done, g3->done);
  wl_subsurface_set_desync (u1); wl_subsurface_set_desync (u2); wl_subsurface_set_desync (u3);
  Frame *h3 = frame_on (s3); wl_surface_damage (s3, 0, 0, 20, 20); wl_surface_commit (s3); wait_for (c->d, &h3->done, 2000);
  check ("wl_subsurface.request.set_desync", h3->done == 1, "no frame for a desynchronized grandchild");
  wl_subsurface_set_sync (u1);
  Frame *h2 = frame_on (s2); wl_surface_commit (s2); wait_for (c->d, &h2->done, 500);
  check ("wl_subsurface.sync.inherited", h2->done == 0, "child of a synchronized child did not wait");
  wl_surface_commit (s1); wl_surface_commit (w->s); wait_for (c->d, &h2->done, 2000);
  check ("wl_subsurface.sync.request.set_sync", h2->done == 1, "not applied with the parents");
  /* Cached state is applied when the child turns desynchronized. */
  wl_subsurface_set_desync (u2);
  Frame *h1 = frame_on (s1); wl_surface_commit (s1); wait_for (c->d, NULL, 200); wl_subsurface_set_desync (u1); wl_display_roundtrip (c->d); wait_for (c->d, &h1->done, 1500);
  check ("wl_subsurface.set_desync.applies_cache", h1->done == 1, "cached state not applied");
  wl_subsurface_destroy (u3); wl_surface_destroy (s3); wl_surface_destroy (s2); wl_subsurface_destroy (u2);
  wl_display_roundtrip (c->d); check ("wl_subsurface.destroy.parent_first", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));

  /* wp_presentation. */
  check ("wp_presentation.event.clock_id", c->clock == CLOCK_MONOTONIC || c->clock == 4, "clock %u", c->clock);
  Fb *p1 = feedback (c, w->s);
  struct timespec t0; clock_gettime (c->clock, &t0);
  wl_surface_damage (w->s, 0, 0, 5, 5); wl_surface_commit (w->s); wait_for (c->d, &p1->presented, 2000);
  struct timespec t1; clock_gettime (c->clock, &t1);
  double a0 = t0.tv_sec + t0.tv_nsec / 1e9, a1 = t1.tv_sec + t1.tv_nsec / 1e9, at = p1->sec + p1->nsec / 1e9;
  check ("wp_presentation_feedback.event.presented", p1->presented == 1 && !p1->discarded, "presented %d discarded %d", p1->presented, p1->discarded);
  check ("wp_presentation_feedback.presented.clock", p1->presented && at > a0 - 0.1 && at < a1 + 0.1, "stamp %.3f, clock %.3f..%.3f", at, a0, a1);
  check ("wp_presentation_feedback.presented.refresh", p1->refresh > 1000000 && p1->refresh < 100000000, "refresh %u", p1->refresh);
  check ("wp_presentation_feedback.event.sync_output", p1->sync >= 1, "no sync_output");
  Fb *p2 = feedback (c, w->s); wl_surface_commit (w->s); Fb *p3 = feedback (c, w->s); wl_surface_commit (w->s); wait_for (c->d, &p3->presented, 2000);
  check ("wp_presentation_feedback.event.discarded.superseded", p2->discarded + p2->presented == 1 && p3->presented == 1, "first %d/%d second %d/%d", p2->presented, p2->discarded, p3->presented, p3->discarded);
  struct wl_surface *tmp = wl_compositor_create_surface (c->comp);
  Fb *p4 = feedback (c, tmp); wl_surface_commit (tmp); wl_surface_destroy (tmp); wl_display_roundtrip (c->d); wait_for (c->d, &p4->discarded, 800);
  check ("wp_presentation_feedback.discarded.surface_destroyed", p4->discarded == 1, "presented %d discarded %d", p4->presented, p4->discarded);
  Fb *p5 = feedback (c, w->s); wait_for (c->d, &p5->presented, 300);
  check ("wp_presentation.feedback.without_commit", !p5->presented && !p5->discarded, "answered without a commit");

  /* Fractional scale, single pixel, idle inhibit, regions. */
  struct wp_fractional_scale_v1 *fs = NULL;
  if (c->frac) { fs = wp_fractional_scale_manager_v1_get_fractional_scale (c->frac, w->s); wp_fractional_scale_v1_add_listener (fs, &frac_l, NULL); wait_for (c->d, (int *) &fscale, 1000);
  check ("wp_fractional_scale_v1.event.preferred_scale", fscale == 120u * (uint32_t) o.s || (fscale > 120 && fscale <= 120u * o.s), "preferred %u for scale %d", fscale, o.s); }
  struct wl_buffer *px = wp_single_pixel_buffer_manager_v1_create_u32_rgba_buffer (c->single, 0xffffffffu, 0, 0, 0xffffffffu);
  Buf sp = { 0 }; wl_buffer_add_listener (px, &b_listener, &sp);
  struct wp_viewport *v = wp_viewporter_get_viewport (c->vp, w->s); wp_viewport_set_destination (v, 100, 80);
  Frame *f8 = frame_on (w->s); wl_surface_attach (w->s, px, 0, 0); wl_surface_damage (w->s, 0, 0, 100, 80); wl_surface_commit (w->s); wait_for (c->d, &f8->done, 2000);
  check ("wp_single_pixel_buffer_manager_v1.request.create_u32_rgba_buffer", f8->done == 1 && !wl_display_get_error (c->d), "frame %d error %d", f8->done, wl_display_get_error (c->d));
  wl_buffer_destroy (px); wp_viewport_destroy (v); put (w->s, one); if (fs) wp_fractional_scale_v1_destroy (fs);
  if (c->idle) { struct zwp_idle_inhibitor_v1 *in = zwp_idle_inhibit_manager_v1_create_inhibitor (c->idle, w->s); wl_display_roundtrip (c->d); zwp_idle_inhibitor_v1_destroy (in); zwp_idle_inhibit_manager_v1_destroy (c->idle);
  }
  wl_display_roundtrip (c->d); check ("zwp_idle_inhibit_manager_v1.request.create_inhibitor+destroy", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  struct wl_region *rg = wl_compositor_create_region (c->comp);
  wl_region_add (rg, 0, 0, INT32_MAX, INT32_MAX); wl_region_subtract (rg, 10, 10, 20, 20); wl_region_add (rg, -5, -5, -1, 10); wl_region_subtract (rg, 0, 0, 0, 0);
  wl_surface_set_opaque_region (w->s, rg); wl_surface_set_input_region (w->s, rg); wl_region_destroy (rg);
  wl_surface_damage (w->s, -100, -100, INT32_MAX, INT32_MAX); wl_surface_damage_buffer (w->s, 500, 500, 10, 10); wl_surface_damage (w->s, 0, 0, -1, 0);
  Frame *f9 = frame_on (w->s); wl_surface_commit (w->s); wait_for (c->d, &f9->done, 2000);
  wl_surface_set_opaque_region (w->s, NULL); wl_surface_set_input_region (w->s, NULL); wl_surface_commit (w->s);
  wl_display_roundtrip (c->d);
  check ("wl_region.request.add+subtract+destroy.and.damage.huge", f9->done == 1 && !wl_display_get_error (c->d), "frame %d error %d", f9->done, wl_display_get_error (c->d));
  /* Sync subsurface committing often while its parent never does. */
  struct wl_surface *s4 = wl_compositor_create_surface (c->comp); struct wl_subsurface *u4 = wl_subcompositor_get_subsurface (c->sub, s4, w->s);
  for (int i = 0; i < 500; i++) { wl_surface_damage (s4, i, 0, 1, 1); wl_surface_commit (s4); if (i % 100 == 99) wl_display_roundtrip (c->d); }
  check ("wl_subsurface.sync.many_commits", !wl_display_get_error (c->d), "error %d", wl_display_get_error (c->d));
  wl_subsurface_destroy (u4);
  /* What a surface was asked for and never committed goes with it. */
  for (int i = 0; i < 6000 && !wl_display_get_error (c->d); i++) {
    struct wl_surface *t = wl_compositor_create_surface (c->comp); Frame *f = frame_on (t); (void) f; wl_surface_destroy (t);
    if (i % 200 == 199) wl_display_roundtrip (c->d);
  }
  check ("wl_surface.destroy.pending_frame_callbacks_go_too", !wl_display_get_error (c->d), "error %d after destroying surfaces with a frame asked", wl_display_get_error (c->d));
  wl_display_disconnect (c->d);
  printf ("done protocol\n");
  return 0;
}
