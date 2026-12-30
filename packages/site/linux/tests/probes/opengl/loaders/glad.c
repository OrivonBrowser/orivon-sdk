/* glad 2's own loader (glad --api gl:compatibility=2.1,egl=1.5,gles2=3.0 c --loader): it opens libEGL.so.1 and
 * libGL.so.1 (-DES: libGLESv2.so.2) by name. The program calls no function of them itself. */
#include <stdio.h>
#include <glad/egl.h>
#ifdef ES
#include <glad/gles2.h>
#else
#include <glad/gl.h>
#endif

static void check(const char *id, int good, const char *seen) {
  if (good) printf("ok %s\n", id); else printf("not ok %s %s\n", id, seen);
}

int main(void) {
  check("glad.egl", gladLoaderLoadEGL(NULL) != 0, "0");
  EGLDisplay dpy = eglGetDisplay(EGL_DEFAULT_DISPLAY);
  check("glad.display", eglInitialize(dpy, NULL, NULL), "no display");
  check("glad.egl.again", gladLoaderLoadEGL(dpy) != 0, "0");
  const EGLint cfg_at[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE,
#ifdef ES
    EGL_OPENGL_ES2_BIT,
#else
    EGL_OPENGL_BIT,
#endif
    EGL_RED_SIZE, 8, EGL_NONE };
#ifdef ES
  eglBindAPI(EGL_OPENGL_ES_API);
  const EGLint ctx_at[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };
#else
  eglBindAPI(EGL_OPENGL_API);
  const EGLint ctx_at[] = { EGL_NONE };
#endif
  EGLConfig cfg = 0; EGLint n = 0;
  eglChooseConfig(dpy, cfg_at, &cfg, 1, &n);
  const EGLint size[] = { EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE };
  EGLSurface surface = eglCreatePbufferSurface(dpy, cfg, size);
  EGLContext context = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ctx_at);
  check("glad.context", n == 1 && eglMakeCurrent(dpy, surface, surface, context), "not current");
#ifdef ES
  int version = gladLoaderLoadGLES2();
#else
  int version = gladLoaderLoadGL();
#endif
  check("glad.gl", version != 0, "0");
  if (version) {
    unsigned char pixel[4] = { 0 };
    glClearColor(0, 1, 0, 1);
    glClear(GL_COLOR_BUFFER_BIT);
    glReadPixels(3, 3, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, pixel);
    check("glad.draw", pixel[1] == 255 && pixel[0] == 0, "not green");
    check("glad.version", GLAD_VERSION_MAJOR(version) >= 2, "below 2");
  }
#ifdef ES
  gladLoaderUnloadGLES2();
#else
  gladLoaderUnloadGL();
#endif
  gladLoaderUnloadEGL();
  check("glad.unload", 1, "-");
  return 0;
}
