/* A program that opens a Wayland connection, starts EGL on it, shows a frame in a window and ends both, three hundred
 * times: each round has an EGLDisplay of its own. A conformance suite does so case by case. Linux is the judge. */
#include <wayland-client.h>
#include <wayland-egl.h>
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <stdio.h>
#include <string.h>
#include "xdg-shell-client-protocol.h"
#include "../check.h"

static struct wl_compositor *compositor;
static struct xdg_wm_base *wm;
static int ready;
static void ping(void *d, struct xdg_wm_base *b, uint32_t serial) { xdg_wm_base_pong(b, serial); }
static const struct xdg_wm_base_listener wm_listener = {ping};
static void global(void *d, struct wl_registry *r, uint32_t name, const char *iface, uint32_t version) {
    if (!strcmp(iface, "wl_compositor")) compositor = wl_registry_bind(r, name, &wl_compositor_interface, 4);
    if (!strcmp(iface, "xdg_wm_base")) { wm = wl_registry_bind(r, name, &xdg_wm_base_interface, 1); xdg_wm_base_add_listener(wm, &wm_listener, 0); }
}
static void gone(void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener reg_listener = {global, gone};
static void configure(void *d, struct xdg_surface *s, uint32_t serial) { xdg_surface_ack_configure(s, serial); ready = 1; }
static const struct xdg_surface_listener surface_listener = {configure};

static const char *round_trip(void) {
    struct wl_display *wl = wl_display_connect(NULL);
    if (!wl) return "wl_display_connect";
    struct wl_registry *reg = wl_display_get_registry(wl);
    wl_registry_add_listener(reg, &reg_listener, 0);
    if (wl_display_roundtrip(wl) < 0) return "the registry";
    struct wl_surface *surface = wl_compositor_create_surface(compositor);
    struct xdg_surface *x = xdg_wm_base_get_xdg_surface(wm, surface);
    struct xdg_toplevel *top = xdg_surface_get_toplevel(x);
    xdg_surface_add_listener(x, &surface_listener, 0);
    ready = 0; wl_surface_commit(surface);
    while (!ready && wl_display_dispatch(wl) >= 0) {}
    EGLDisplay dpy = eglGetDisplay((EGLNativeDisplayType)wl);
    if (!dpy) return "eglGetDisplay";
    if (!eglInitialize(dpy, 0, 0)) return "eglInitialize";
    EGLConfig cfg; EGLint n = 0;
    const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE}, two[] = {EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE};
    if (!eglChooseConfig(dpy, attribs, &cfg, 1, &n) || !n) return "eglChooseConfig";
    struct wl_egl_window *window = wl_egl_window_create(surface, 64, 64);
    EGLSurface s = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)window, 0);
    if (!s) return "eglCreateWindowSurface";
    EGLContext c = eglCreateContext(dpy, cfg, 0, two);
    if (!c) return "eglCreateContext";
    if (!eglMakeCurrent(dpy, s, s, c)) return "eglMakeCurrent";
    glClearColor(0, 1, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
    if (glGetError() || !eglSwapBuffers(dpy, s)) return "a frame";
    eglMakeCurrent(dpy, 0, 0, 0); eglDestroyContext(dpy, c); eglDestroySurface(dpy, s); wl_egl_window_destroy(window); eglTerminate(dpy);
    xdg_toplevel_destroy(top); xdg_surface_destroy(x); wl_surface_destroy(surface); xdg_wm_base_destroy(wm); wl_compositor_destroy(compositor); wl_registry_destroy(reg);
    wl_display_disconnect(wl);
    return 0;
}
int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    const char *why = 0; int i;
    for (i = 0; i < 300 && !why; i++) why = round_trip();
    CHECK("reconnect.three-hundred-times", !why, "round %d: %s, %#x", i, why, eglGetError());
    printf("end\n");
    return 0;
}
