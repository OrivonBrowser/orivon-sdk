// Every request, event and error of the window protocols that needs no hand of the person. Linux (weston) is the judge
// where it has the protocol; otherwise the protocol's own words.
#include "common.h"

#define E(c, claim, iface, code) expect_error (claim, c, #iface, code)
#define S xdg_surface
#define WM xdg_wm_base

static void wm_errors (void) {
  Conn *c = open_conn (); Win *w = window (c, 0, 0); (void) w; xdg_wm_base_destroy (c->wm);
  expect_alive ("xdg_wm_base.error.defunct_surfaces-accepted-as-weston", c);
  c = open_conn (); xdg_wm_base_destroy (c->wm); expect_alive ("xdg_wm_base.destroy", c);
  c = open_conn (); struct wl_surface *s = wl_compositor_create_surface (c->compositor);
  xdg_wm_base_get_xdg_surface (c->wm, s); xdg_wm_base_get_xdg_surface (c->wm, s);
  E (c, "xdg_wm_base.error.role-twice", xdg_wm_base, XDG_WM_BASE_ERROR_ROLE);
  c = open_conn (); s = wl_compositor_create_surface (c->compositor);
  wl_surface_attach (s, buffer_of (c, 8, 8, 0), 0, 0); wl_surface_commit (s); xdg_wm_base_get_xdg_surface (c->wm, s);
  E (c, "xdg_wm_base.error.invalid_surface_state-committed", xdg_wm_base, XDG_WM_BASE_ERROR_INVALID_SURFACE_STATE);
  c = open_conn (); s = wl_compositor_create_surface (c->compositor);
  wl_surface_attach (s, buffer_of (c, 8, 8, 0), 0, 0); xdg_wm_base_get_xdg_surface (c->wm, s);
  expect_alive ("xdg_wm_base.error.invalid_surface_state-attached-accepted-as-weston", c);
  c = open_conn (); w = surface_only (c); struct xdg_positioner *p = xdg_wm_base_create_positioner (c->wm); Win *par = window (c, 100, 100);
  xdg_surface_get_popup (w->x, par->x, p); E (c, "xdg_wm_base.error.invalid_positioner", xdg_wm_base, XDG_WM_BASE_ERROR_INVALID_POSITIONER);
  c = open_conn (); w = surface_only (c); p = positioner (c, 10, 10, 0, 0, 1, 1); xdg_surface_get_popup (w->x, NULL, p);
  wl_surface_commit (w->s); E (c, "xdg_wm_base.error.invalid_popup_parent-null", xdg_wm_base, XDG_WM_BASE_ERROR_INVALID_POPUP_PARENT);
  c = open_conn (); Win *bare = surface_only (c); w = surface_only (c); p = positioner (c, 10, 10, 0, 0, 1, 1); xdg_surface_get_popup (w->x, bare->x, p);
  wl_surface_commit (w->s); expect_alive ("xdg_wm_base.error.invalid_popup_parent-no-role-accepted-as-weston", c);
  c = open_conn (); par = window (c, 200, 200); Win *m1 = popup_of (c, par, positioner (c, 50, 50, 0, 0, 1, 1)); wl_surface_commit (m1->s); settle (c); attach (m1, 50, 50, 1); settle (c);
  Win *m2 = popup_of (c, m1, positioner (c, 40, 40, 0, 0, 1, 1)); wl_surface_commit (m2->s); settle (c); attach (m2, 40, 40, 2); settle (c);
  xdg_popup_destroy (m1->p); expect_alive ("xdg_wm_base.error.not_the_topmost_popup-without-a-grab-accepted-as-weston", c);
}

static void surface_errors (void) {
  Conn *c = open_conn (); Win *w = surface_only (c); xdg_surface_set_window_geometry (w->x, 0, 0, 1, 1);
  E (c, "xdg_surface.error.not_constructed-geometry", xdg_surface, XDG_SURFACE_ERROR_NOT_CONSTRUCTED);
  c = open_conn (); w = surface_only (c); xdg_surface_ack_configure (w->x, 1);
  E (c, "xdg_surface.error.not_constructed-ack", xdg_surface, XDG_SURFACE_ERROR_NOT_CONSTRUCTED);
  c = open_conn (); w = toplevel (c); xdg_surface_get_toplevel (w->x);
  E (c, "xdg_surface.error.already_constructed", xdg_surface, XDG_SURFACE_ERROR_ALREADY_CONSTRUCTED);
  c = open_conn (); w = toplevel (c); attach (w, 10, 10, 1);
  E (c, "xdg_surface.error.unconfigured_buffer", xdg_surface, XDG_SURFACE_ERROR_UNCONFIGURED_BUFFER);
  c = open_conn (); w = toplevel (c); w->ack = 0; wl_surface_commit (w->s); settle (c); attach (w, 10, 10, 1);
  E (c, "xdg_surface.error.unconfigured_buffer-unacked", xdg_surface, XDG_SURFACE_ERROR_UNCONFIGURED_BUFFER);
  c = open_conn (); w = window (c, 100, 100); xdg_surface_ack_configure (w->x, w->serial + 1000);
  E (c, "xdg_surface.error.invalid_serial-never-sent", xdg_surface, XDG_SURFACE_ERROR_INVALID_SERIAL);
  c = open_conn (); w = window (c, 100, 100); xdg_surface_ack_configure (w->x, w->serial);
  printf ("# acked twice: %d\n", error_of (c, NULL)); close_conn (c);
  c = open_conn (); w = toplevel (c); w->ack = 0; wl_surface_commit (w->s); settle (c); uint32_t first = w->serial;
  xdg_toplevel_set_maximized (w->t); settle (c); uint32_t second = w->serial; xdg_surface_ack_configure (w->x, second); settle (c);
  xdg_surface_ack_configure (w->x, first); printf ("# an older serial after a newer one: %d\n", error_of (c, NULL)); close_conn (c);
  c = open_conn (); w = window (c, 100, 100); xdg_surface_set_window_geometry (w->x, 0, 0, 0, 10);
  E (c, "xdg_surface.error.invalid_size-zero", xdg_surface, XDG_SURFACE_ERROR_INVALID_SIZE);
  c = open_conn (); w = window (c, 100, 100); xdg_surface_set_window_geometry (w->x, 0, 0, 10, -1);
  E (c, "xdg_surface.error.invalid_size-negative", xdg_surface, XDG_SURFACE_ERROR_INVALID_SIZE);
  c = open_conn (); w = window (c, 100, 100); xdg_surface_destroy (w->x);
  { int e = error_of (c, NULL); CHECK ("xdg_surface.error.defunct_role_object", e == XDG_SURFACE_ERROR_DEFUNCT_ROLE_OBJECT, "error %d (%d)", e, 0); close_conn (c); }
  c = open_conn (); w = window (c, 100, 100); destroy_window (w); expect_alive ("xdg_surface.destroy", c);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_destroy (w->t); as_toplevel (w); wl_surface_attach (w->s, NULL, 0, 0); wl_surface_commit (w->s); settle (c);
  attach (w, 100, 100, 1); expect_alive ("xdg_surface.get_toplevel-again-after-destroy", c);
}

static void toplevel_requests (void) {
  Conn *c = open_conn (); Win *w = window (c, 0, 0);
  CHECK ("xdg_toplevel.configure", w->toplevel_configures >= 1 && w->configures >= 1, "%d toplevel, %d surface configures", w->toplevel_configures, w->configures);
  CHECK ("xdg_toplevel.wm_capabilities", (w->caps & (1 << XDG_TOPLEVEL_WM_CAPABILITIES_MAXIMIZE)) && (w->caps & (1 << XDG_TOPLEVEL_WM_CAPABILITIES_MINIMIZE)) && (w->caps & (1 << XDG_TOPLEVEL_WM_CAPABILITIES_FULLSCREEN)), "caps %x (%d)", w->caps, 0);
  CHECK ("xdg_toplevel.configure_bounds", w->bounds_w > 0 && w->bounds_h > 0, "bounds %dx%d", w->bounds_w, w->bounds_h);
  attach (w, 300, 200, 1); settle (c);
  xdg_toplevel_set_maximized (w->t); settle (c);
  CHECK ("xdg_toplevel.set_maximized", w->states & (1 << XDG_TOPLEVEL_STATE_MAXIMIZED), "states %x, %d wide", w->states, w->w);
  CHECK ("xdg_toplevel.state.maximized-size", w->w > 300 && w->h > 200, "size %dx%d", w->w, w->h);
  xdg_toplevel_set_fullscreen (w->t, NULL); settle (c);
  CHECK ("xdg_toplevel.set_fullscreen", w->states & (1 << XDG_TOPLEVEL_STATE_FULLSCREEN), "states %x, %d wide", w->states, w->w);
  xdg_toplevel_unset_fullscreen (w->t); settle (c);
  CHECK ("xdg_toplevel.unset_fullscreen", !(w->states & (1 << XDG_TOPLEVEL_STATE_FULLSCREEN)) && (w->states & (1 << XDG_TOPLEVEL_STATE_MAXIMIZED)), "states %x, %d wide", w->states, w->w);
  xdg_toplevel_unset_maximized (w->t); settle (c);
  CHECK ("xdg_toplevel.unset_maximized", !(w->states & (1 << XDG_TOPLEVEL_STATE_MAXIMIZED)), "states %x, %d wide", w->states, w->w);
  printf ("# restored size %dx%d\n", w->w, w->h);
  int before = w->configures; xdg_toplevel_unset_maximized (w->t); settle (c);
  CHECK ("xdg_toplevel.unset_maximized-twice-answered", w->configures > before, "configures %d then %d", before, w->configures);
  before = w->configures; xdg_toplevel_unset_fullscreen (w->t); settle (c);
  CHECK ("xdg_toplevel.unset_fullscreen-never-set-answered", w->configures > before, "configures %d then %d", before, w->configures);
  xdg_toplevel_set_title (w->t, "a"); xdg_toplevel_set_title (w->t, ""); xdg_toplevel_set_title (w->t, "\xe6\x97\xa5\xe6\x9c\xac \xd7\x90 emoji \xf0\x9f\x90\xa7");
  xdg_toplevel_set_app_id (w->t, "org.example.probe"); xdg_toplevel_show_window_menu (w->t, c->seat, 0, 1, 1);
  xdg_toplevel_set_minimized (w->t); xdg_toplevel_set_minimized (w->t); settle (c);
  expect_alive ("xdg_toplevel.titles-menu-minimize", c);

  c = open_conn (); w = toplevel (c); xdg_toplevel_set_maximized (w->t); wl_surface_commit (w->s); settle (c);
  CHECK ("xdg_toplevel.set_maximized-before-first-commit", w->states & (1 << XDG_TOPLEVEL_STATE_MAXIMIZED), "states %x, width %d", w->states, w->w); close_conn (c);
  c = open_conn (); w = toplevel (c); xdg_toplevel_set_fullscreen (w->t, NULL); wl_surface_commit (w->s); settle (c);
  CHECK ("xdg_toplevel.set_fullscreen-before-first-commit", w->states & (1 << XDG_TOPLEVEL_STATE_FULLSCREEN), "states %x, width %d", w->states, w->w); close_conn (c);

  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_resize (w->t, c->seat, 0, 3); E (c, "xdg_toplevel.error.invalid_resize_edge-3", xdg_toplevel, XDG_TOPLEVEL_ERROR_INVALID_RESIZE_EDGE);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_resize (w->t, c->seat, 0, 11); E (c, "xdg_toplevel.error.invalid_resize_edge-11", xdg_toplevel, XDG_TOPLEVEL_ERROR_INVALID_RESIZE_EDGE);
  c = open_conn (); w = window (c, 100, 100); for (int e = 0; e <= 10; e++) if ((e & 3) != 3 && e != 7) xdg_toplevel_resize (w->t, c->seat, 12345, e); xdg_toplevel_move (w->t, c->seat, 12345);
  expect_alive ("xdg_toplevel.move-resize-with-a-serial-of-no-press", c);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_set_parent (w->t, w->t); E (c, "xdg_toplevel.error.invalid_parent-self", xdg_toplevel, XDG_TOPLEVEL_ERROR_INVALID_PARENT);
  c = open_conn (); w = window (c, 100, 100); Win *b = window (c, 100, 100), *d = window (c, 100, 100);
  xdg_toplevel_set_parent (b->t, w->t); xdg_toplevel_set_parent (d->t, b->t); xdg_toplevel_set_parent (w->t, d->t);
  E (c, "xdg_toplevel.error.invalid_parent-loop-of-three", xdg_toplevel, XDG_TOPLEVEL_ERROR_INVALID_PARENT);
  c = open_conn (); w = window (c, 300, 200); b = window (c, 100, 100); d = window (c, 80, 80); xdg_toplevel_set_parent (b->t, w->t); xdg_toplevel_set_parent (d->t, b->t); settle (c);
  destroy_window (w); settle (c); destroy_window (b); settle (c); xdg_toplevel_set_parent (d->t, NULL); expect_alive ("xdg_toplevel.set_parent-parent-closed-first", c);
  c = open_conn (); w = window (c, 0, 0); b = window (c, 100, 100); xdg_toplevel_set_parent (b->t, w->t); xdg_toplevel_set_parent (w->t, b->t);
  settle (c); printf ("# loop through an unmapped parent: %d\n", error_of (c, NULL)); close_conn (c);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_set_max_size (w->t, -1, 0); E (c, "xdg_toplevel.error.invalid_size-max", xdg_toplevel, XDG_TOPLEVEL_ERROR_INVALID_SIZE);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_set_min_size (w->t, 0, -1); E (c, "xdg_toplevel.error.invalid_size-min", xdg_toplevel, XDG_TOPLEVEL_ERROR_INVALID_SIZE);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_set_min_size (w->t, 200, 200); xdg_toplevel_set_max_size (w->t, 100, 100); wl_surface_commit (w->s);
  expect_alive ("xdg_toplevel.error.invalid_size-max-below-min-accepted-as-weston", c);
  c = open_conn (); w = window (c, 100, 100); xdg_toplevel_set_min_size (w->t, 200, 200); xdg_toplevel_set_min_size (w->t, 0, 0); xdg_toplevel_set_max_size (w->t, 100, 100); wl_surface_commit (w->s);
  expect_alive ("xdg_toplevel.set_min_size-takes-effect-at-commit", c);
}

static void popup_requests (void) {
  Conn *c = open_conn (); Win *par = window (c, 300, 200); Win *m = popup_of (c, par, positioner (c, 50, 40, 10, 10, 1, 1)); wl_surface_commit (m->s); settle (c);
  CHECK ("xdg_popup.configure", m->configures >= 1 && m->pw == 50 && m->ph == 40, "%dx%d", m->pw, m->ph);
  attach (m, 50, 40, 2); settle (c);
  struct xdg_positioner *p = positioner (c, 60, 30, 20, 20, 1, 1); xdg_popup_reposition (m->p, p, 77); settle (c);
  CHECK ("xdg_popup.reposition", m->pw == 60 && m->ph == 30, "%dx%d", m->pw, m->ph);
  CHECK ("xdg_popup.repositioned", m->repositioned == 1 && m->token == 77, "%d with token %d", m->repositioned, m->token);
  xdg_popup_reposition (m->p, p, 78); xdg_popup_reposition (m->p, p, 79); settle (c);
  CHECK ("xdg_popup.reposition-thrice", m->repositioned == 3 && m->token == 79, "%d, token %d", m->repositioned, m->token);
  destroy_popup (m); expect_alive ("xdg_popup.destroy", c);
  c = open_conn (); par = window (c, 300, 200); m = popup_of (c, par, positioner (c, 50, 40, 10, 10, 1, 1)); wl_surface_commit (m->s); settle (c); attach (m, 50, 40, 2); settle (c);
  xdg_popup_grab (m->p, c->seat, 1); E (c, "xdg_popup.error.invalid_grab", xdg_popup, XDG_POPUP_ERROR_INVALID_GRAB);
  c = open_conn (); par = window (c, 300, 200); m = popup_of (c, par, positioner (c, 50, 40, 10, 10, 1, 1)); xdg_popup_grab (m->p, c->seat, 999999); wl_surface_commit (m->s); settle (c);
  printf ("# a grab with a serial of no press, the program having the keyboard: popup_done %d\n", m->done); expect_alive ("xdg_popup.grab-stale-serial", c);
  c = open_conn (); par = window (c, 300, 200); Win *m1 = popup_of (c, par, positioner (c, 80, 60, 10, 10, 1, 1)); wl_surface_commit (m1->s); settle (c); attach (m1, 80, 60, 1); settle (c);
  wl_surface_attach (par->s, NULL, 0, 0); wl_surface_commit (par->s); settle (c);
  CHECK ("xdg_popup.popup_done-parent-unmapped", m1->done == 1, "popup_done %d times (%d)", m1->done, 0);
  xdg_popup_destroy (m1->p); expect_alive ("xdg_popup.destroy-after-parent-unmapped", c);
  c = open_conn (); par = toplevel (c); m = popup_of (c, par, positioner (c, 50, 40, 10, 10, 1, 1)); wl_surface_commit (m->s); settle (c);
  if (error_of (c, NULL) == -1 && m->configures) { attach (m, 50, 40, 2); settle (c); }
  printf ("# popup of an unmapped parent: configures %d done %d error %d\n", m->configures, m->done, error_of (c, NULL)); close_conn (c);
  c = open_conn (); par = window (c, 400, 300); Win *chain[4]; Win *over = par;
  for (int i = 0; i < 4; i++) { chain[i] = popup_of (c, over, positioner (c, 60, 60, 30, 30, 1, 1)); wl_surface_commit (chain[i]->s); settle (c); attach (chain[i], 60, 60, i); settle (c); over = chain[i]; }
  CHECK ("xdg_popup.nested-four-deep", chain[3]->configures > 0 && chain[3]->px == chain[0]->px, "fourth at %d,%d", chain[3]->px, chain[3]->py);
  for (int i = 3; i >= 0; i--) destroy_popup (chain[i]);
  expect_alive ("xdg_popup.nested-destroy-from-the-top", c);
}

static void positioner_errors (void) {
  struct { const char *id; int what, a, b; } bad[] = {
    { "size-zero", 0, 0, 10 }, { "size-negative", 0, 10, -1 }, { "anchor-rect-negative", 1, -1, 1 }, { "anchor-9", 2, 9, 0 }, { "gravity-9", 3, 9, 0 }, { "adjustment-64", 4, 64, 0 } };
  for (unsigned i = 0; i < sizeof bad / sizeof *bad; i++) {
    Conn *c = open_conn (); struct xdg_positioner *p = xdg_wm_base_create_positioner (c->wm); char id[96]; snprintf (id, sizeof id, "xdg_positioner.error.invalid_input-%s", bad[i].id);
    if (bad[i].what == 0) xdg_positioner_set_size (p, bad[i].a, bad[i].b);
    if (bad[i].what == 1) xdg_positioner_set_anchor_rect (p, 0, 0, bad[i].a, bad[i].b);
    if (bad[i].what == 2) xdg_positioner_set_anchor (p, bad[i].a);
    if (bad[i].what == 3) xdg_positioner_set_gravity (p, bad[i].a);
    if (bad[i].what == 4) { xdg_positioner_set_constraint_adjustment (p, bad[i].a); printf ("# adjustment 64: %d\n", error_of (c, NULL)); close_conn (c); continue; }
    expect_error (id, c, "xdg_positioner", XDG_POSITIONER_ERROR_INVALID_INPUT);
  }
  Conn *c = open_conn (); Win *par = window (c, 300, 200); struct xdg_positioner *p = positioner (c, 50, 40, 5, 5, 0, 0);
  xdg_positioner_set_reactive (p); xdg_positioner_set_parent_size (p, 10, 10); xdg_positioner_set_parent_configure (p, 3); xdg_positioner_set_offset (p, -3, 4);
  Win *m = popup_of (c, par, p); xdg_positioner_destroy (p); wl_surface_commit (m->s); settle (c);
  CHECK ("xdg_positioner.anchor-rect-empty", m->configures == 1, "%d configures (%d)", m->configures, 0);
  expect_alive ("xdg_positioner.destroy-reactive-parent_size-parent_configure", c);
}

static void on_deco (void *d, struct zxdg_toplevel_decoration_v1 *z, uint32_t mode) { *(uint32_t *) d = mode; }
static const struct zxdg_toplevel_decoration_v1_listener deco_l = { on_deco };
static void on_kde_mode (void *d, struct org_kde_kwin_server_decoration *k, uint32_t mode) { *(uint32_t *) d = mode; }
static const struct org_kde_kwin_server_decoration_listener kde_one_l = { on_kde_mode };

static void decorations (void) {
  Conn *c = open_conn (); Win *w = toplevel (c); uint32_t mode = 0;
  if (!c->deco) { printf ("# no zxdg_decoration_manager_v1\n"); close_conn (c); } else {
    struct zxdg_toplevel_decoration_v1 *z = zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t); zxdg_toplevel_decoration_v1_add_listener (z, &deco_l, &mode);
    wl_surface_commit (w->s); settle (c);
    CHECK ("zxdg_toplevel_decoration_v1.configure", mode == 1 || mode == 2, "mode %d (%d)", mode, 0);
    zxdg_toplevel_decoration_v1_set_mode (z, 2); settle (c); CHECK ("zxdg_toplevel_decoration_v1.set_mode-server", mode == 2, "mode %d (%d)", mode, 0);
    zxdg_toplevel_decoration_v1_set_mode (z, 1); settle (c); CHECK ("zxdg_toplevel_decoration_v1.set_mode-client", mode == 1, "mode %d (%d)", mode, 0);
    zxdg_toplevel_decoration_v1_unset_mode (z); settle (c); CHECK ("zxdg_toplevel_decoration_v1.unset_mode", mode == 2 || mode == 1, "mode %d (%d)", mode, 0);
    printf ("# unset_mode gives %u\n", mode);
    attach (w, 200, 100, 1); zxdg_toplevel_decoration_v1_destroy (z); wl_surface_commit (w->s); settle (c);
    z = zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t);
    printf ("# decoration asked for after a buffer: %d\n", error_of (c, NULL)); close_conn (c);
    c = open_conn (); w = toplevel (c); zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t); zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t);
    { int e = error_of (c, NULL); CHECK ("zxdg_toplevel_decoration_v1.error.already_constructed", e == ZXDG_TOPLEVEL_DECORATION_V1_ERROR_ALREADY_CONSTRUCTED, "error %d (%d)", e, 0); close_conn (c); }
    c = open_conn (); w = toplevel (c); zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t); xdg_toplevel_destroy (w->t);
    expect_alive ("zxdg_toplevel_decoration_v1.error.orphaned-accepted", c);
    c = open_conn (); w = toplevel (c); z = zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t); zxdg_toplevel_decoration_v1_set_mode (z, 3);
    E (c, "zxdg_toplevel_decoration_v1.error.invalid_mode", zxdg_toplevel_decoration_v1, 3);
    c = open_conn (); w = window (c, 100, 100); z = zxdg_decoration_manager_v1_get_toplevel_decoration (c->deco, w->t);
    expect_alive ("zxdg_toplevel_decoration_v1.error.unconfigured_buffer-accepted", c);
    c = open_conn (); zxdg_decoration_manager_v1_destroy (c->deco); expect_alive ("zxdg_decoration_manager_v1.destroy", c);
  }
  c = open_conn (); w = window (c, 100, 100);
  if (!c->kde) { printf ("# no org_kde_kwin_server_decoration_manager\n"); close_conn (c); return; }
  CHECK ("org_kde_kwin_server_decoration_manager.default_mode", c->kde_default <= 2, "mode %d (%d)", c->kde_default, 0);
  struct org_kde_kwin_server_decoration *k = org_kde_kwin_server_decoration_manager_create (c->kde, w->s); mode = 99; org_kde_kwin_server_decoration_add_listener (k, &kde_one_l, &mode); settle (c);
  CHECK ("org_kde_kwin_server_decoration_manager.create", mode != 99, "mode %d (%d)", mode, 0);
  for (int m = 0; m <= 2; m++) { org_kde_kwin_server_decoration_request_mode (k, m); settle (c); char id[80]; snprintf (id, sizeof id, "org_kde_kwin_server_decoration.request_mode-%d", m); CHECK (id, mode == (uint32_t) m, "mode %d, asked %d", mode, m); }
  org_kde_kwin_server_decoration_release (k); expect_alive ("org_kde_kwin_server_decoration.release", c);
}

static void on_token (void *d, struct xdg_activation_token_v1 *t, const char *token) { snprintf (d, 128, "%s", token); }
static const struct xdg_activation_token_v1_listener token_l = { on_token };
static void activation (void) {
  Conn *c = open_conn (); if (!c->activation) { printf ("# no xdg_activation_v1\n"); close_conn (c); return; }
  Win *w = window (c, 100, 100); char token[128] = "";
  struct xdg_activation_token_v1 *t = xdg_activation_v1_get_activation_token (c->activation); xdg_activation_token_v1_add_listener (t, &token_l, token);
  xdg_activation_token_v1_set_serial (t, 4242, c->seat); xdg_activation_token_v1_set_app_id (t, "x"); xdg_activation_token_v1_set_surface (t, w->s); xdg_activation_token_v1_commit (t); settle (c);
  CHECK ("xdg_activation_token_v1.done", token[0] != 0, "token of %d bytes (%d)", (int) strlen (token), 0);
  xdg_activation_v1_activate (c->activation, token, w->s); xdg_activation_v1_activate (c->activation, "no such token", w->s); xdg_activation_v1_activate (c->activation, "", w->s);
  xdg_activation_token_v1_destroy (t); xdg_activation_v1_destroy (c->activation); expect_alive ("xdg_activation_v1.activate", c);
  c = open_conn (); t = xdg_activation_v1_get_activation_token (c->activation); xdg_activation_token_v1_commit (t); xdg_activation_token_v1_commit (t);
  E (c, "xdg_activation_token_v1.error.already_used-commit", xdg_activation_token_v1, XDG_ACTIVATION_TOKEN_V1_ERROR_ALREADY_USED);
  c = open_conn (); t = xdg_activation_v1_get_activation_token (c->activation); xdg_activation_token_v1_commit (t); xdg_activation_token_v1_set_app_id (t, "late");
  E (c, "xdg_activation_token_v1.error.already_used-set-after", xdg_activation_token_v1, XDG_ACTIVATION_TOKEN_V1_ERROR_ALREADY_USED);
}

struct Handle { char text[128]; int destroyed; };
static void on_handle (void *d, struct zxdg_exported_v2 *e, const char *h) { snprintf (((struct Handle *) d)->text, 128, "%s", h); }
static const struct zxdg_exported_v2_listener exported_l = { on_handle };
static void on_gone (void *d, struct zxdg_imported_v2 *i) { ((struct Handle *) d)->destroyed++; }
static const struct zxdg_imported_v2_listener imported_l = { on_gone };
static void foreign (void) {
  Conn *a = open_conn (), *b = open_conn (); if (!a->exporter || !b->importer) { printf ("# no xdg-foreign\n"); close_conn (a); close_conn (b); return; }
  Win *par = window (a, 200, 150), *kid = window (b, 100, 80); struct Handle h = { "", 0 }, got = { "", 0 }, other = { "", 0 };
  struct zxdg_exported_v2 *e = zxdg_exporter_v2_export_toplevel (a->exporter, par->s); zxdg_exported_v2_add_listener (e, &exported_l, &h); settle (a);
  CHECK ("zxdg_exported_v2.handle", h.text[0] != 0, "%d bytes (%d)", (int) strlen (h.text), 0);
  struct zxdg_imported_v2 *i = zxdg_importer_v2_import_toplevel (b->importer, h.text); zxdg_imported_v2_add_listener (i, &imported_l, &got); zxdg_imported_v2_set_parent_of (i, kid->s); settle (b);
  CHECK ("zxdg_imported_v2.set_parent_of", got.destroyed == 0 && wl_display_get_error (b->display) == 0, "destroyed %d error %d", got.destroyed, wl_display_get_error (b->display));
  struct zxdg_imported_v2 *j = zxdg_importer_v2_import_toplevel (b->importer, "no such handle"); zxdg_imported_v2_add_listener (j, &imported_l, &other); settle (b);
  CHECK ("zxdg_imported_v2.destroyed-unknown-handle", other.destroyed == 1, "%d (%d)", other.destroyed, 0);
  zxdg_exported_v2_destroy (e); settle (a); settle (b);
  CHECK ("zxdg_imported_v2.destroyed-export-withdrawn", got.destroyed == 1, "%d (%d)", got.destroyed, 0);
  e = zxdg_exporter_v2_export_toplevel (a->exporter, par->s); struct Handle h2 = { "", 0 }, got2 = { "", 0 }; zxdg_exported_v2_add_listener (e, &exported_l, &h2); settle (a);
  i = zxdg_importer_v2_import_toplevel (b->importer, h2.text); zxdg_imported_v2_add_listener (i, &imported_l, &got2); settle (b);
  destroy_window (par); settle (a); settle (b);
  CHECK ("zxdg_imported_v2.destroyed-window-closed", got2.destroyed == 1, "%d (%d)", got2.destroyed, 0);
  close_conn (a); close_conn (b);
  a = open_conn (); Win *s = surface_only (a); zxdg_exporter_v2_export_toplevel (a->exporter, s->s);
  E (a, "zxdg_exporter_v2.error.invalid_surface", zxdg_exporter_v2, ZXDG_EXPORTER_V2_ERROR_INVALID_SURFACE);
  a = open_conn (); Win *w = window (a, 100, 100); e = zxdg_exporter_v2_export_toplevel (a->exporter, w->s); zxdg_exported_v2_add_listener (e, &exported_l, &h); settle (a);
  i = zxdg_importer_v2_import_toplevel (a->importer, h.text); zxdg_imported_v2_set_parent_of (i, wl_compositor_create_surface (a->compositor));
  E (a, "zxdg_imported_v2.error.invalid_surface", zxdg_imported_v2, ZXDG_IMPORTED_V2_ERROR_INVALID_SURFACE);
  a = open_conn (); zxdg_exporter_v2_destroy (a->exporter); zxdg_importer_v2_destroy (a->importer); expect_alive ("zxdg_exporter_v2.destroy-importer-destroy", a);
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); alarm (60);
  const char *only = argc > 1 ? argv[1] : "";
#define RUN(f) if (!*only || !strcmp (only, #f)) { printf ("# %s\n", #f); f (); }
  RUN (wm_errors) RUN (surface_errors) RUN (toplevel_requests) RUN (popup_requests) RUN (positioner_errors) RUN (decorations) RUN (activation) RUN (foreign)
  printf ("done, %d not ok\n", failures);
  return 0;
}
