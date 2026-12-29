/* limit-gl: contexts of one program, and the memory of its buffers on the card. */
#include "limit.h"
#include <EGL/egl.h>
#include <GLES3/gl3.h>
static EGLDisplay dpy; static EGLConfig cfg;
static const EGLint three[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
static const EGLint small[] = { EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE };
static int contexts (void) {
  EGLContext c[24]; EGLSurface s[24]; int n = 0;
  for (; n < 24; n++) {
    c[n] = eglCreateContext (dpy, cfg, EGL_NO_CONTEXT, three); if (c[n] == EGL_NO_CONTEXT) { printf ("eglCreateContext: 0x%x\n", eglGetError ()); break; }
    s[n] = eglCreatePbufferSurface (dpy, cfg, small);
    if (!eglMakeCurrent (dpy, s[n], s[n], c[n])) { printf ("eglMakeCurrent: 0x%x\n", eglGetError ()); eglDestroyContext (dpy, c[n]); break; }
    glClear (GL_COLOR_BUFFER_BIT); glFinish ();
    if (glGetError () != GL_NO_ERROR) { eglDestroyContext (dpy, c[n]); break; }
  }
  eglMakeCurrent (dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
  for (int i = 0; i < n; i++) { eglDestroyContext (dpy, c[i]); eglDestroySurface (dpy, s[i]); }
  return n;
}
static int memory (void) {
  EGLContext c = eglCreateContext (dpy, cfg, EGL_NO_CONTEXT, three); EGLSurface s = eglCreatePbufferSurface (dpy, cfg, small);
  if (!eglMakeCurrent (dpy, s, s, c)) return -1;
  GLuint b[24]; int n = 0; GLenum e = 0; glGenBuffers (24, b);
  for (; n < 24; n++) { glBindBuffer (GL_ARRAY_BUFFER, b[n]); glBufferData (GL_ARRAY_BUFFER, 256 << 20, NULL, GL_STATIC_DRAW); glFinish (); e = glGetError (); if (e) break; }
  printf ("glBufferData: 0x%x at %d\n", e, n + 1);
  glDeleteBuffers (24, b); glFinish (); while (glGetError ()) ;
  eglMakeCurrent (dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT); eglDestroyContext (dpy, c); eglDestroySurface (dpy, s);
  return n * 256;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  dpy = eglGetDisplay (EGL_DEFAULT_DISPLAY); if (!eglInitialize (dpy, NULL, NULL)) { printf ("not ok H007 no EGL\n"); return 1; }
  const EGLint want[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE }; EGLint got = 0;
  eglChooseConfig (dpy, want, &cfg, 1, &got);
  int a = contexts (), b = contexts ();
  judge ("H007", "contexts of one program", a, b, 1, 24);
  a = memory (); b = memory ();
  judge ("H009", "MiB of buffers on the card", a, b, 1024, 2048);
  return 0;
}
