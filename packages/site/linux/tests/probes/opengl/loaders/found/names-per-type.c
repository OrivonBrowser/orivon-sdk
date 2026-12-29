/* GL names are one namespace a type: on Mesa the first vertex array and the first buffer of a context are both 1. Here
 * one counter names every object, so the buffer is 2. A program that relies on it draws nothing and errs
 * (GL_INVALID_OPERATION): GTK 3's own OpenGL Area demo binds its vertex array's name as its buffer.
 * pkg-config egl glesv2 gl; prints "vao 1 buffer 1" on Mesa. */
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <stdio.h>

int main(void) {
  EGLDisplay d = eglGetDisplay(EGL_DEFAULT_DISPLAY);
  eglInitialize(d, NULL, NULL);
  const EGLint at[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE };
  const EGLint three[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE }, size[] = { EGL_WIDTH, 4, EGL_HEIGHT, 4, EGL_NONE };
  EGLConfig c; EGLint n;
  eglChooseConfig(d, at, &c, 1, &n);
  EGLSurface s = eglCreatePbufferSurface(d, c, size);
  eglMakeCurrent(d, s, s, eglCreateContext(d, c, EGL_NO_CONTEXT, three));
  GLuint vao = 0, buffer = 0;
  glGenVertexArrays(1, &vao);
  glGenBuffers(1, &buffer);
  printf("vao %u buffer %u\n", vao, buffer);
  return 0;
}
