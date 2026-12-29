// EGL and wayland-egl that link and report no display, until the real libraries are built.
#include <stddef.h>
#include <EGL/egl.h>
struct wl_surface;
struct wl_egl_window;
EGLDisplay eglGetDisplay(EGLNativeDisplayType d) { return EGL_NO_DISPLAY; }
EGLBoolean eglInitialize(EGLDisplay d, EGLint *a, EGLint *b) { return 0; }
EGLBoolean eglTerminate(EGLDisplay d) { return 0; }
void (*eglGetProcAddress(const char *n))(void) { return NULL; }
EGLBoolean eglChooseConfig(EGLDisplay d, const EGLint *a, EGLConfig *c, EGLint n, EGLint *out) { return 0; }
EGLContext eglCreateContext(EGLDisplay d, EGLConfig c, EGLContext s, const EGLint *a) { return EGL_NO_CONTEXT; }
EGLBoolean eglDestroyContext(EGLDisplay d, EGLContext c) { return 0; }
EGLSurface eglCreatePbufferSurface(EGLDisplay d, EGLConfig c, const EGLint *a) { return EGL_NO_SURFACE; }
EGLSurface eglCreateWindowSurface(EGLDisplay d, EGLConfig c, EGLNativeWindowType w, const EGLint *a) { return EGL_NO_SURFACE; }
EGLBoolean eglDestroySurface(EGLDisplay d, EGLSurface s) { return 0; }
EGLBoolean eglMakeCurrent(EGLDisplay d, EGLSurface a, EGLSurface b, EGLContext c) { return 0; }
EGLBoolean eglSwapBuffers(EGLDisplay d, EGLSurface s) { return 0; }
EGLBoolean eglSwapInterval(EGLDisplay d, EGLint i) { return 0; }
const char *eglQueryString(EGLDisplay d, EGLint n) { return NULL; }
EGLBoolean eglGetConfigAttrib(EGLDisplay d, EGLConfig c, EGLint a, EGLint *v) { return 0; }
EGLBoolean eglWaitNative(EGLint e) { return 0; }
EGLBoolean eglWaitGL(void) { return 0; }
EGLBoolean eglBindAPI(EGLenum a) { return 0; }
EGLint eglGetError(void) { return EGL_NOT_INITIALIZED; }
EGLBoolean eglQuerySurface(EGLDisplay d, EGLSurface s, EGLint a, EGLint *v) { return 0; }
EGLBoolean eglSurfaceAttrib(EGLDisplay d, EGLSurface s, EGLint a, EGLint v) { return 0; }
EGLBoolean eglReleaseThread(void) { return 0; }
EGLDisplay eglGetPlatformDisplay(EGLenum p, void *n, const EGLAttrib *a) { return EGL_NO_DISPLAY; }
EGLContext eglGetCurrentContext(void) { return EGL_NO_CONTEXT; }
EGLDisplay eglGetCurrentDisplay(void) { return EGL_NO_DISPLAY; }
EGLSurface eglGetCurrentSurface(EGLint r) { return EGL_NO_SURFACE; }
struct wl_egl_window *wl_egl_window_create(struct wl_surface *s, int w, int h) { return NULL; }
void wl_egl_window_destroy(struct wl_egl_window *w) {}
void wl_egl_window_resize(struct wl_egl_window *w, int a, int b, int c, int d) {}
void wl_egl_window_get_attached_size(struct wl_egl_window *w, int *a, int *b) {}
EGLenum eglQueryAPI(void) { return EGL_OPENGL_ES_API; }
