/* A handle that was never given, or was given back, is an error and never a crash (EGL 1.5 section 3.1). */
#include "common.h"
#include "check.h"

static void want(const char *id, int ok, EGLint error) {
    EGLint got = eglGetError();
    CHECK(id, !ok && got == error, "result %d error %#x, not %#x", ok, got, error);
}

int main(void) {
    start(3);
    int local = 0;
    void *none = (void *)-1, *wrong = &local;
    const EGLint pa[] = {EGL_WIDTH, 8, EGL_HEIGHT, 8, EGL_NONE}, ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLint v = 0;

    want("handle.destroy-context", eglDestroyContext(dpy, none), EGL_BAD_CONTEXT);
    want("handle.query-context", eglQueryContext(dpy, wrong, EGL_CONFIG_ID, &v), EGL_BAD_CONTEXT);
    want("handle.share-context", eglCreateContext(dpy, cfg, wrong, ca) != EGL_NO_CONTEXT, EGL_BAD_CONTEXT);
    want("handle.current-context", eglMakeCurrent(dpy, surf, surf, wrong), EGL_BAD_CONTEXT);
    want("handle.current-surface", eglMakeCurrent(dpy, wrong, wrong, ctx), EGL_BAD_SURFACE);
    want("handle.destroy-surface", eglDestroySurface(dpy, none), EGL_BAD_SURFACE);
    want("handle.query-surface", eglQuerySurface(dpy, wrong, EGL_WIDTH, &v), EGL_BAD_SURFACE);
    want("handle.surface-attrib", eglSurfaceAttrib(dpy, wrong, EGL_MIPMAP_LEVEL, 0), EGL_BAD_SURFACE);
    want("handle.swap", eglSwapBuffers(dpy, wrong), EGL_BAD_SURFACE);
    want("handle.destroy-sync", eglDestroySync(dpy, none), EGL_BAD_PARAMETER);

    EGLSurface p = eglCreatePbufferSurface(dpy, cfg, pa);
    EGLContext c = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ca);
    CHECK("handle.destroy-once", eglDestroySurface(dpy, p) && eglDestroyContext(dpy, c), "error %#x", eglGetError());
    want("handle.destroy-surface-twice", eglDestroySurface(dpy, p), EGL_BAD_SURFACE);
    want("handle.destroy-context-twice", eglDestroyContext(dpy, c), EGL_BAD_CONTEXT);
    want("handle.query-destroyed-surface", eglQuerySurface(dpy, p, EGL_WIDTH, &v), EGL_BAD_SURFACE);
    want("handle.current-destroyed", eglMakeCurrent(dpy, p, p, ctx), EGL_BAD_SURFACE);

    /* The attribute errors of EGL 1.5 sections 3.4 to 3.7. */
    const EGLint odd[] = {0x1234, 0, EGL_NONE}, bind[] = {EGL_BIND_TO_TEXTURE_RGB, 4, EGL_NONE}, tex[] = {EGL_TEXTURE_FORMAT, EGL_TEXTURE_RGB, EGL_NONE};
    EGLConfig one;
    EGLint n = 0;
    want("handle.choose-bad-value", eglChooseConfig(dpy, bind, &one, 1, &n), EGL_BAD_ATTRIBUTE);
    want("handle.pbuffer-bad-attribute", eglCreatePbufferSurface(dpy, cfg, odd) != EGL_NO_SURFACE, EGL_BAD_ATTRIBUTE);
    want("handle.pbuffer-texture", eglCreatePbufferSurface(dpy, cfg, tex) != EGL_NO_SURFACE, EGL_BAD_MATCH);
    want("handle.context-bad-attribute", eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, odd) != EGL_NO_CONTEXT, EGL_BAD_ATTRIBUTE);
    want("handle.current-surface-which", eglGetCurrentSurface(EGL_NONE) != EGL_NO_SURFACE, EGL_BAD_PARAMETER);
    want("handle.surface-bad-attribute", eglSurfaceAttrib(dpy, surf, 0, 0), EGL_BAD_ATTRIBUTE);
    EGLSurface pm = eglCreatePixmapSurface(dpy, none, (EGLNativePixmapType)0, NULL);
    EGLint why = eglGetError(); /* two faults at once: Mesa names the pixmap */
    CHECK("handle.pixmap-bad-config", !pm && (why == EGL_BAD_CONFIG || why == EGL_BAD_NATIVE_PIXMAP), "error %#x", why);
    want("handle.bind-tex-image", eglBindTexImage(dpy, EGL_NO_SURFACE, EGL_BACK_BUFFER), EGL_BAD_SURFACE);
    eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    want("handle.interval-no-context", eglSwapInterval(dpy, 0), EGL_BAD_CONTEXT);
    eglMakeCurrent(dpy, surf, surf, ctx);

    /* Destroyed while current: usable until released, its handle gone. */
    EGLContext d = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ca);
    eglMakeCurrent(dpy, surf, surf, d);
    eglDestroyContext(dpy, d);
    glClearColor(0, 1, 0, 1);
    glClear(GL_COLOR_BUFFER_BIT);
    unsigned char px[4] = {0};
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("handle.current-after-destroy", px[1] == 255 && eglGetCurrentContext() == d, "green %d", px[1]);
    want("handle.destroy-current-twice", eglDestroyContext(dpy, d), EGL_BAD_CONTEXT);
    CHECK("handle.release", eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT), "error %#x", eglGetError());
    printf("end\n");
    return 0;
}
