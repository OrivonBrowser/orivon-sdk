/* eglInitialize, a window surface and eglTerminate on one wl_display, a hundred times: each takes a wl_registry, which
 * Wayland cannot destroy, and the display allows a connection 64 of them. Linux is the judge. */
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include <wayland-egl.h>
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "xdg-shell-client-protocol.h"
#include "check.h"

static struct wl_compositor *compositor;
static struct xdg_wm_base *wm;

static void ping(void *d, struct xdg_wm_base *b, uint32_t serial) { xdg_wm_base_pong(b, serial); }
static const struct xdg_wm_base_listener wm_listener = {ping};
static void global(void *d, struct wl_registry *r, uint32_t name, const char *iface, uint32_t version) {
    if (!strcmp(iface, "wl_compositor")) compositor = wl_registry_bind(r, name, &wl_compositor_interface, 4);
    if (!strcmp(iface, "xdg_wm_base")) { wm = wl_registry_bind(r, name, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener(wm, &wm_listener, 0); }
}
static void gone(void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener reg_listener = {global, gone};
static void configure(void *d, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure(s, serial); *(int *)d = 1; }
static const struct xdg_surface_listener surface_listener = {configure};

struct win { struct wl_surface *s; struct wl_egl_window *egl; EGLSurface surf; int ready; };

static void open_window(struct wl_display *wl, struct win *w, int width, int height) {
    w->s = wl_compositor_create_surface(compositor);
    struct xdg_surface *x = xdg_wm_base_get_xdg_surface(wm, w->s);
    xdg_surface_add_listener(x, &surface_listener, &w->ready);
    xdg_toplevel_set_title(xdg_surface_get_toplevel(x), "probe");
    wl_surface_commit(w->s);
    while (!w->ready && wl_display_dispatch(wl) >= 0) {}
    w->egl = wl_egl_window_create(w->s, width, height);
}

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    struct wl_display *wl = wl_display_connect(NULL);
    wl_registry_add_listener(wl_display_get_registry(wl), &reg_listener, 0);
    wl_display_roundtrip(wl);
    static struct win a;
    open_window(wl, &a, 64, 64);
    EGLDisplay dpy = eglGetDisplay((EGLNativeDisplayType)wl);
    int i;
    for (i = 0; i < 100; i++) {
        EGLConfig cfg; EGLint n = 0;
        const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_NONE};
        if (!eglInitialize(dpy, 0, 0) || !eglChooseConfig(dpy, attribs, &cfg, 1, &n)) break;
        EGLSurface s = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)a.egl, 0);
        if (!s) break;
        eglDestroySurface(dpy, s);
        eglTerminate(dpy);
    }
    CHECK("reinit.hundred-times", i == 100 && !wl_display_get_error(wl), "failed at %d, wayland error %d", i, wl_display_get_error(wl));
    printf("end\n");
    return 0;
}
