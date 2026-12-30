/* What every probe here starts with: a pbuffer context of OpenGL ES 3, on any display. */
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static EGLDisplay dpy;
static EGLConfig cfg;
static EGLContext ctx;
static EGLSurface surf;

static void start(int version) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    dpy = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    EGLint major, minor, count;
    if (!eglInitialize(dpy, &major, &minor)) { printf("not ok init %#x\n", eglGetError()); exit(1); }
    const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
                              EGL_DEPTH_SIZE, 24, EGL_STENCIL_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE};
    if (!eglChooseConfig(dpy, attribs, &cfg, 1, &count) || count < 1) { printf("not ok config\n"); exit(1); }
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, version, EGL_NONE}, pa[] = {EGL_WIDTH, 64, EGL_HEIGHT, 64, EGL_NONE};
    ctx = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ca);
    surf = eglCreatePbufferSurface(dpy, cfg, pa);
    if (!eglMakeCurrent(dpy, surf, surf, ctx)) { printf("not ok current %#x\n", eglGetError()); exit(1); }
}
