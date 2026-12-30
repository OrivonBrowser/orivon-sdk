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

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    struct wl_display *wl = wl_display_connect(NULL);
    if (!wl) { printf("not ok wayland\n"); return 1; }
    wl_registry_add_listener(wl_display_get_registry(wl), &reg_listener, 0);
    wl_display_roundtrip(wl);

    PFNEGLGETPLATFORMDISPLAYEXTPROC platform = (void *)eglGetProcAddress("eglGetPlatformDisplayEXT");
    EGLDisplay dpy = platform(EGL_PLATFORM_WAYLAND_KHR, wl, NULL);
    CHECK("EGL_KHR_platform_wayland", dpy != EGL_NO_DISPLAY, "%#x", eglGetError());
    CHECK("EGL_EXT_platform_wayland", dpy != EGL_NO_DISPLAY, "none");
    const char *client = eglQueryString(EGL_NO_DISPLAY, EGL_EXTENSIONS);
    CHECK("EGL_EXT_client_extensions", client && strstr(client, "EGL_EXT_platform_base"), "%s", client);
    eglInitialize(dpy, 0, 0);
    EGLConfig cfg; EGLint n;
    const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_DEPTH_SIZE, 16, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE};
    eglChooseConfig(dpy, attribs, &cfg, 1, &n);
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLContext ctx = eglCreateContext(dpy, cfg, 0, ca);
    static struct win a, b;
    open_window(wl, &a, 200, 150);
    a.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)a.egl, 0);
    CHECK("eglCreateWindowSurface", a.surf != EGL_NO_SURFACE && eglMakeCurrent(dpy, a.surf, a.surf, ctx), "%#x", eglGetError());
    CHECK("eglCreateWindowSurface.twice", !eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)a.egl, 0) && eglGetError() == EGL_BAD_ALLOC, "made a second surface of one window");
    EGLint v = 0;
    eglQuerySurface(dpy, a.surf, EGL_WIDTH, &v);
    CHECK("eglQuerySurface.window", v == 200, "%d", v);
    GLint vp[4]; glGetIntegerv(GL_VIEWPORT, vp);
    CHECK("eglMakeCurrent.first-viewport", vp[2] == 200 && vp[3] == 150, "%d %d", vp[2], vp[3]);

    for (int interval = 0; interval <= 2; interval++) {
        char id[64]; snprintf(id, sizeof id, "eglSwapInterval.%d", interval);
        eglSwapInterval(dpy, interval);
        double t = now(); int good = 1;
        for (int i = 0; i < 30; i++) { paint(0, i / 30.0f, 0); good &= eglSwapBuffers(dpy, a.surf); }
        glFinish();
        printf("# 30 swaps at interval %d: %.0f ms\n", interval, (now() - t) * 1000);
        CHECK(id, good && !err(), "swap failed");
    }
    eglSwapInterval(dpy, 1);

    int sizes_ok = 1, seen_w = 0, seen_h = 0;
    for (int i = 0; i < 40 && sizes_ok; i++) {
        int w = 100 + (i * 37) % 200, h = 80 + (i * 53) % 150;
        wl_egl_window_resize(a.egl, w, h, 0, 0);
        paint(0, 0, 0); eglSwapBuffers(dpy, a.surf); /* the new size is taken at a swap */
        EGLint qw, qh; eglQuerySurface(dpy, a.surf, EGL_WIDTH, &qw); eglQuerySurface(dpy, a.surf, EGL_HEIGHT, &qh);
        glViewport(0, 0, w, h); paint(1, 1, 1);
        seen_w = qw, seen_h = qh;
        sizes_ok = qw == w && qh == h && pixel(w - 1, h - 1) == 0xffffffffu && !err();
        eglSwapBuffers(dpy, a.surf);
    }
    CHECK("wl_egl_window_resize.each-frame", sizes_ok, "surface %dx%d", seen_w, seen_h);
    wl_egl_window_resize(a.egl, 200, 150, 0, 0); eglSwapBuffers(dpy, a.surf);

    /* As a toolkit does it: resize, draw into a framebuffer of its own, then draw the window. That frame has the new size. */
    GLuint own, orb; glGenRenderbuffers(1, &orb); glBindRenderbuffer(GL_RENDERBUFFER, orb); glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, 8, 8);
    glGenFramebuffers(1, &own); glBindFramebuffer(GL_FRAMEBUFFER, own); glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, orb);
    paint(0, 1, 0);
    wl_egl_window_resize(a.egl, 320, 260, 0, 0);
    paint(0, 1, 0);
    glBindFramebuffer(GL_FRAMEBUFFER, 0); glViewport(0, 0, 320, 260); paint(1, 1, 1);
    EGLint nw, nh; eglQuerySurface(dpy, a.surf, EGL_WIDTH, &nw); eglQuerySurface(dpy, a.surf, EGL_HEIGHT, &nh);
    CHECK("wl_egl_window_resize.first-draw", nw == 320 && nh == 260 && pixel(319, 259) == 0xffffffffu && !err(), "surface %dx%d corner %#x", nw, nh, pixel(319, 259));
    eglSwapBuffers(dpy, a.surf);
    wl_egl_window_resize(a.egl, 200, 150, 0, 0); paint(0, 0, 0); eglSwapBuffers(dpy, a.surf);
    glDeleteFramebuffers(1, &own); glDeleteRenderbuffers(1, &orb);

    open_window(wl, &b, 120, 100);
    PFNEGLCREATEPLATFORMWINDOWSURFACEEXTPROC make = (void *)eglGetProcAddress("eglCreatePlatformWindowSurfaceEXT");
    b.surf = eglCreatePlatformWindowSurface(dpy, cfg, b.egl, NULL);
    CHECK("eglCreatePlatformWindowSurface", b.surf != EGL_NO_SURFACE && make, "%#x", eglGetError());
    eglMakeCurrent(dpy, b.surf, b.surf, ctx);
    GLint db = 0, rb = 0; glGetIntegerv(GL_DRAW_BUFFER0, &db); glGetIntegerv(GL_READ_BUFFER, &rb);
    CHECK("window2.default-buffers", db == GL_BACK && rb == GL_BACK, "draw %#x read %#x", db, rb);
    GLint fbo = -1; glGetIntegerv(GL_FRAMEBUFFER_BINDING, &fbo);
    CHECK("window2.framebuffer-0", fbo == 0, "%d", fbo);
    const GLenum back = GL_BACK; glDrawBuffers(1, &back); glReadBuffer(GL_BACK);
    CHECK("window2.glDrawBuffers-back", !err(), "error");
    glViewport(0, 0, 120, 100); paint(0, 0, 1);
    CHECK("window2.draw", pixel(5, 5) == 0xffff0000u && !err(), "%#x", pixel(5, 5));
    CHECK("window2.swap", eglSwapBuffers(dpy, b.surf), "%#x", eglGetError());
    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    glViewport(0, 0, 200, 150); paint(1, 0, 0);
    CHECK("window1.after-window2", pixel(5, 5) == 0xff0000ffu && !err(), "%#x", pixel(5, 5));
    eglSwapBuffers(dpy, a.surf);

    /* An error of a running frame is told by the swap after it at the latest. */
    paint(1, 0, 0); eglSwapBuffers(dpy, a.surf);
    glEnable(0x1234);
    GLenum first = glGetError();
    paint(1, 0, 0); eglSwapBuffers(dpy, a.surf);
    if (!first) first = glGetError();
    CHECK("glGetError.after-swap", first == GL_INVALID_ENUM, "%#x", first);
    while (glGetError()) {}
    static struct win c;
    open_window(wl, &c, 64, 64);
    c.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)c.egl, 0);
    eglMakeCurrent(dpy, c.surf, c.surf, ctx); paint(0, 1, 0); eglSwapBuffers(dpy, c.surf);
    CHECK("eglDestroySurface.window-current", eglDestroySurface(dpy, c.surf), "%#x", eglGetError());
    paint(1, 1, 0);
    EGLBoolean swapped = eglSwapBuffers(dpy, c.surf); EGLint why = eglGetError();
    CHECK("eglDestroySurface.swap-destroyed", !swapped && why == EGL_BAD_SURFACE && !err(), "swapped %d egl %#x", swapped, why);
    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    wl_egl_window_destroy(c.egl);

    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    for (int i = 0; i < 3; i++) {
        eglMakeCurrent(dpy, a.surf, a.surf, ctx); glViewport(0, 0, 200, 150); paint(1, 0, 0); eglSwapBuffers(dpy, a.surf);
        eglMakeCurrent(dpy, b.surf, b.surf, ctx); glViewport(0, 0, 120, 100); paint(0, 0, 1); eglSwapBuffers(dpy, b.surf);
    }
    /* The window destroyed before its surface, a mistake Mesa allows for: nothing is written into it after. */
    static struct win d;
    open_window(wl, &d, 64, 64);
    d.surf = eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)d.egl, 0);
    eglMakeCurrent(dpy, d.surf, d.surf, ctx); paint(0, 1, 0); eglSwapBuffers(dpy, d.surf);
    wl_egl_window_destroy(d.egl);
    static void *volatile taken[64];
    for (int i = 0; i < 64; i++) { taken[i] = malloc(64 + i % 4 * 16); memset(taken[i], 0x5a, 64); }
    paint(1, 0, 0);
    EGLBoolean after = eglSwapBuffers(dpy, d.surf); EGLint code = eglGetError();
    CHECK("wl_egl_window_destroy.first", after && code == EGL_SUCCESS, "swapped %d egl %#x", after, code);
    int kept = 1;
    eglMakeCurrent(dpy, a.surf, a.surf, ctx);
    eglDestroySurface(dpy, d.surf);
    for (int i = 0; i < 64; i++) for (int k = 0; k < 64; k++) kept &= ((unsigned char *)taken[i])[k] == 0x5a;
    CHECK("wl_egl_window_destroy.untouched", kept, "memory of the program written");
    wl_display_roundtrip(wl);
    printf("end\n");
    double until = now() + 60;
    while (now() < until) wl_display_roundtrip(wl), usleep(100000);
    return 0;
}
