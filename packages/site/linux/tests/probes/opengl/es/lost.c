/* Window surfaces: swap intervals, two windows, a size that changes at every frame, errors after a swap, destroy while
 * current. Weston (headless) is the judge. The last picture is the first window red and the second blue. */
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


static EGLDisplay dpy; static EGLConfig cfg; static EGLContext ctx; static struct win a;

/* lost.c [wait]: the graphics process is taken away while frames are drawn. eglSwapBuffers must fail with
 * EGL_CONTEXT_LOST, and a new context must draw again. */
int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    struct wl_display *wl = wl_display_connect(NULL);
    wl_registry_add_listener(wl_display_get_registry(wl), &reg_listener, 0);
    wl_display_roundtrip(wl);
    dpy = eglGetDisplay((EGLNativeDisplayType)wl);
    eglInitialize(dpy, 0, 0);
    EGLint n;
    const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE};
    eglChooseConfig(dpy, attribs, &cfg, 1, &n);
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    ctx = eglCreateContext(dpy, cfg, 0, ca);
    open_window(wl, &a, 200, 150);
    a.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)a.egl, 0);
    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    int frames = 0; EGLint why = EGL_SUCCESS; double from = now(), said = from;
    printf("drawing\n");
    while (now() - from < 40) {
        paint(1, 0, 0);
        if (!eglSwapBuffers(dpy, a.surf)) { why = eglGetError(); break; }
        frames++;
        if (now() - said > 1) { said = now(); printf("frames %d error %#x\n", frames, glGetError()); }
    }
    printf("stopped after %d frames, %#x\n", frames, why);
    CHECK("lost.swap-says-context-lost", why == EGL_CONTEXT_LOST, "%#x", why);
    eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    eglDestroySurface(dpy, a.surf); eglDestroyContext(dpy, ctx);
    int tries = 0;
    for (; tries < 40; tries++) {
        ctx = eglCreateContext(dpy, cfg, 0, ca);
        if (ctx) {
            a.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)a.egl, 0);
            if (a.surf && eglMakeCurrent(dpy, a.surf, a.surf, ctx)) break;
            printf("surface %#x\n", eglGetError());
        } else printf("context %#x\n", eglGetError());
        usleep(500000);
    }
    CHECK("lost.new-context", tries < 40, "none");
    paint(0, 1, 0);
    unsigned v = pixel(10, 10);
    CHECK("lost.draws-again", v == 0xff00ff00u, "%#x error %#x", v, glGetError());
    CHECK("lost.swaps-again", eglSwapBuffers(dpy, a.surf), "%#x", eglGetError());
    paint(0, 1, 0);
    CHECK("lost.second-swap", eglSwapBuffers(dpy, a.surf), "%#x", eglGetError());
    printf("shown\n");
    sleep(12);
    printf("end\n");
    return 0;
}
