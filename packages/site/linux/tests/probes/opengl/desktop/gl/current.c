/* The program in use is a context's own; and a unit holds for a program what was bound for the fixed pipeline. */
#include "probe.h"

static void current (EGLContext c) { eglMakeCurrent (eglGetCurrentDisplay (), eglGetCurrentSurface (EGL_DRAW), eglGetCurrentSurface (EGL_DRAW), c); }

static GLuint program (const char *fragment) {
  const char *vertex = "void main() { gl_TexCoord[0] = gl_MultiTexCoord0; gl_Position = gl_Vertex; }\n";
  GLuint v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram ();
  glShaderSource (v, 1, &vertex, NULL), glShaderSource (f, 1, &fragment, NULL);
  glCompileShader (v), glCompileShader (f), glAttachShader (p, v), glAttachShader (p, f), glLinkProgram (p);
  glDeleteShader (v), glDeleteShader (f);
  return p;
}

static void per_context (void) {
  EGLDisplay dpy = eglGetCurrentDisplay ();
  EGLConfig config;
  EGLint n, id;
  eglQueryContext (dpy, eglGetCurrentContext (), EGL_CONFIG_ID, &id);
  const EGLint want[] = { EGL_CONFIG_ID, id, EGL_NONE };
  eglChooseConfig (dpy, want, &config, 1, &n);
  EGLContext first = eglGetCurrentContext ();
  EGLContext a = eglCreateContext (dpy, config, EGL_NO_CONTEXT, NULL), b = eglCreateContext (dpy, config, a, NULL);
  current (a);
  GLuint p = program ("void main() { gl_FragColor = vec4(0, 1, 0, 1); }\n");
  glUseProgram (p);
  current (b);
  GLint used = -1;
  glGetIntegerv (GL_CURRENT_PROGRAM, &used);
  VAL ("b uses %d", used != 0);
  glViewport (0, 0, W, H), glClear (GL_COLOR_BUFFER_BIT), glColor3f (1, 0, 0), quad (-1, -1, 1, 1), picture ("b fixed");
  glUseProgram (0);
  current (a);
  glGetIntegerv (GL_CURRENT_PROGRAM, &used);
  VAL ("a uses still %d", used == (GLint) p);
  current (b), glUseProgram (p), current (a), glUseProgram (0);
  glDeleteProgram (p);
  current (b);
  VAL ("deleted in use elsewhere %d", glIsProgram (p));
  glViewport (0, 0, W, H), glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1), picture ("b program");
  glUseProgram (0);
  VAL ("gone %d", glIsProgram (p));
  current (first);
  eglDestroyContext (dpy, a), eglDestroyContext (dpy, b);
}

static void rectangle (void) {
  GLuint t, p = program ("#extension GL_ARB_texture_rectangle : enable\nuniform sampler2DRect s;\nvoid main() { gl_FragColor = texture2DRect(s, gl_TexCoord[0].xy * 2.0); }\n");
  const GLubyte texels[4][4] = { { 255, 0, 0, 255 }, { 0, 255, 0, 255 }, { 0, 0, 255, 255 }, { 255, 255, 0, 255 } };
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_RECTANGLE_ARB, t);
  glTexParameteri (GL_TEXTURE_RECTANGLE_ARB, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexImage2D (GL_TEXTURE_RECTANGLE_ARB, 0, GL_RGBA, 2, 2, 0, GL_RGBA, GL_UNSIGNED_BYTE, texels);
  quad (-1, -1, 1, 1);
  picture ("fixed first");
  glUseProgram (p);
  glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1), picture ("after the fixed pipeline");
  glUseProgram (0);
  glDeleteProgram (p), glDeleteTextures (1, &t);
}

static const struct probe_case cases[] = { { "per_context", per_context }, { "rectangle", rectangle } };
int main (int argc, char **argv) { return probe_main (argc, argv, cases, 2, NULL); }
