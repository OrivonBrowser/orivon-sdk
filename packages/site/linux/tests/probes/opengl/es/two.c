/* two.c [once|turns]: two windows of different sizes drawn by one context. Each must keep its own picture: "turns"
 * draws and swaps them one after the other, "once" draws the first, then swaps the second, and only then the first.
 * The picture at the end is the first window red (green after "turns") and the second blue. */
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

static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static unsigned pixel(int x, int y) { unsigned v = 0; glReadPixels(x, y, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &v); return v; }
static void paint(float r, float g, float b) { glClearColor(r, g, b, 1); glClear(GL_COLOR_BUFFER_BIT); }

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    int turns = argc > 1 && !strcmp(argv[1], "turns");
    struct wl_display *wl = wl_display_connect(NULL);
    wl_registry_add_listener(wl_display_get_registry(wl), &reg_listener, 0);
    wl_display_roundtrip(wl);
    EGLDisplay dpy = eglGetDisplay((EGLNativeDisplayType)wl);
    eglInitialize(dpy, 0, 0);
    EGLConfig cfg; EGLint n;
    const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE};
    eglChooseConfig(dpy, attribs, &cfg, 1, &n);
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLContext ctx = eglCreateContext(dpy, cfg, 0, ca);
    static struct win a, b;
    open_window(wl, &a, 260, 200);
    a.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)a.egl, 0);
    open_window(wl, &b, 120, 90);
    b.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)b.egl, 0);
    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    eglSwapInterval(dpy, 0);
    for (int i = 0; i < (turns ? 6 : 1); i++) {
        eglMakeCurrent(dpy, a.surf, a.surf, ctx);
        glViewport(0, 0, 260, 200); paint(turns ? 0 : 1, turns ? 1 : 0, 0);
        if (turns) eglSwapBuffers(dpy, a.surf);
        eglMakeCurrent(dpy, b.surf, b.surf, ctx);
        glViewport(0, 0, 120, 90); paint(0, 0, 1);
        CHECK("two.second-reads-its-own", pixel(60, 45) == 0xffff0000u, "%#x", pixel(60, 45));
        eglSwapBuffers(dpy, b.surf);
    }
    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    if (!turns) {
        unsigned got = pixel(130, 100);
        CHECK("two.first-keeps-what-it-drew", got == 0xff0000ffu, "%#x", got);
        eglSwapBuffers(dpy, a.surf);
    } else {
        glViewport(0, 0, 260, 200); paint(0, 1, 0);
        CHECK("two.first-draws-again", pixel(250, 190) == 0xff00ff00u, "%#x", pixel(250, 190));
        eglSwapBuffers(dpy, a.surf);
    }
    CHECK("two.no-error", !glGetError(), "error");
    wl_display_roundtrip(wl);
    printf("shown\n");
    sleep(5);
    printf("end\n");
    return 0;
}
