/* What the desktop OpenGL probes share: an EGL pbuffer of 32x32 and the lines a case prints. A case is a function; the
 * program runs those named by its arguments, or all. Between cases the fixed pipeline is put back as it began. */
#ifndef PROBE_H
#define PROBE_H
#define GL_GLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GL/gl.h>
#include <GL/glext.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define W 32
#define H 32

struct probe_case { const char *name; void (*run) (void); };
static int probe_index; /* of the case now running */

/* Every second pixel of the frame, then the errors it left. */
static void picture (const char *tag) {
  static unsigned char px[W * H * 4];
  memset (px, 7, sizeof px);
  glReadPixels (0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
  /* A line a row: the console of a tab cuts a long line. */
  for (int y = 0; y < H; y += 2) {
    printf ("PICTURE %s ", tag);
    for (int x = 0; x < W; x += 2) for (int k = 0; k < 4; k++) printf ("%02x", px[(y * W + x) * 4 + k]);
    printf ("\n");
  }
}

static void errors (const char *tag) {
  GLenum e;
  int n = 0;
  while ((e = glGetError ()) && n++ < 4) printf ("VAL %s error %04x\n", tag, e);
}

#define VAL(...) (printf ("VAL "), printf (__VA_ARGS__), printf ("\n"))

static void floats (const char *tag, const GLfloat *v, int n) {
  printf ("VAL %s", tag);
  for (int i = 0; i < n; i++) printf (" %.3f", fabsf (v[i]) < 0.0005f ? 0.0f : v[i]);
  printf ("\n");
}

static void ints (const char *tag, const GLint *v, int n) {
  printf ("VAL %s", tag);
  for (int i = 0; i < n; i++) printf (" %d", v[i]);
  printf ("\n");
}

static void begin_frame (void) {
  glViewport (0, 0, W, H);
  glClearColor (0, 0, 0, 1);
  glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
}

/* A quad over (x0,y0)-(x1,y1) of clip space, with texture coordinates 0..1. */
static void quad (float x0, float y0, float x1, float y1) {
  glBegin (GL_TRIANGLE_FAN);
  glTexCoord2f (0, 0), glVertex2f (x0, y0);
  glTexCoord2f (1, 0), glVertex2f (x1, y0);
  glTexCoord2f (1, 1), glVertex2f (x1, y1);
  glTexCoord2f (0, 1), glVertex2f (x0, y1);
  glEnd ();
}

/* A 4x4 texture whose texels all differ. */
static GLuint checker (void) {
  GLubyte px[4 * 4 * 4];
  for (int i = 0; i < 16; i++) {
    px[i * 4] = (GLubyte) (i * 16), px[i * 4 + 1] = (GLubyte) (255 - i * 12), px[i * 4 + 2] = (i + i / 4) & 1 ? 255 : 0, px[i * 4 + 3] = (GLubyte) (255 - i * 9);
  }
  GLuint t;
  glGenTextures (1, &t);
  glBindTexture (GL_TEXTURE_2D, t);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA8, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  return t;
}

static int probe_main (int argc, char **argv, const struct probe_case *cases, int n, void (*reset) (void)) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  PFNEGLGETPLATFORMDISPLAYEXTPROC get = (PFNEGLGETPLATFORMDISPLAYEXTPROC) eglGetProcAddress ("eglGetPlatformDisplayEXT");
  EGLDisplay dpy = get (0x31DD, EGL_DEFAULT_DISPLAY, NULL);
  EGLint major, minor, count;
  if (!eglInitialize (dpy, &major, &minor) || !eglBindAPI (EGL_OPENGL_API)) return 2;
  EGLConfig config;
  const EGLint want[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_DEPTH_SIZE, 24, EGL_STENCIL_SIZE, 8, EGL_NONE };
  if (!eglChooseConfig (dpy, want, &config, 1, &count) || count != 1) return 3;
  const EGLint size[] = { EGL_WIDTH, W, EGL_HEIGHT, H, EGL_NONE };
  EGLSurface surface = eglCreatePbufferSurface (dpy, config, size);
  EGLContext ctx = eglCreateContext (dpy, config, EGL_NO_CONTEXT, NULL);
  if (!ctx || !eglMakeCurrent (dpy, surface, surface, ctx)) return 4;
  for (int i = 0; i < n; i++) {
    int wanted = argc < 2;
    for (int a = 1; a < argc; a++) wanted |= !strcmp (argv[a], cases[i].name);
    if (!wanted) continue;
    printf ("CASE %s\n", cases[i].name);
    probe_index = i;
    begin_frame ();
    cases[i].run ();
    errors ("end");
    if (reset) reset ();
  }
  printf ("done\n");
  return 0;
}
#endif
