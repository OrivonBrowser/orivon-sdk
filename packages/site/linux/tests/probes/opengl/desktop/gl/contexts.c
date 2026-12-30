/* State belongs to a context: what one context enabled, bound or loaded is not the next one's. */
#include "probe.h"

static EGLDisplay dpy;
static EGLConfig config;
static EGLSurface surface;

static EGLContext make (EGLContext share) {
  EGLContext c = eglCreateContext (dpy, config, share, NULL);
  if (c) eglMakeCurrent (dpy, surface, surface, c);
  return c;
}
static void current (EGLContext c) { eglMakeCurrent (dpy, surface, surface, c); }

/* A near green quad, then a far red one: green where the depth test works. */
static void two (const char *tag) {
  unsigned char p[4];
  glViewport (0, 0, W, H), glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glColor3f (0, 1, 0), glBegin (GL_TRIANGLE_FAN), glVertex3f (-1, -1, 0), glVertex3f (1, -1, 0), glVertex3f (1, 1, 0), glVertex3f (-1, 1, 0), glEnd ();
  glColor3f (1, 0, 0), glBegin (GL_TRIANGLE_FAN), glVertex3f (-1, -1, .5f), glVertex3f (1, -1, .5f), glVertex3f (1, 1, .5f), glVertex3f (-1, 1, .5f), glEnd ();
  glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  VAL ("%s %d %d %d", tag, p[0], p[1], p[2]);
}

static void state (const char *tag) {
  GLfloat m[16];
  GLint texture = -1, matrix = 0;
  glGetFloatv (GL_MODELVIEW_MATRIX, m), glGetIntegerv (GL_TEXTURE_BINDING_2D, &texture), glGetIntegerv (GL_MATRIX_MODE, &matrix);
  VAL ("%s depth %d cull %d light %d translate %.0f mode %x texture %d", tag, glIsEnabled (GL_DEPTH_TEST), glIsEnabled (GL_CULL_FACE), glIsEnabled (GL_LIGHTING), m[12], matrix, texture != 0);
  errors (tag);
}

static void set_all (void) {
  glEnable (GL_DEPTH_TEST), glEnable (GL_CULL_FACE), glMatrixMode (GL_MODELVIEW), glTranslatef (3, 0, 0), glMatrixMode (GL_PROJECTION);
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t);
}

static void recreated (void) {
  EGLContext first = eglGetCurrentContext ();
  EGLContext a = make (EGL_NO_CONTEXT);
  set_all (), state ("a");
  current (first), eglDestroyContext (dpy, a);
  EGLContext b = make (EGL_NO_CONTEXT);
  state ("b fresh");
  glEnable (GL_DEPTH_TEST);
  two ("b depth");
  current (first), eglDestroyContext (dpy, b);
}

static void side_by_side (void) {
  EGLContext first = eglGetCurrentContext ();
  EGLContext a = make (EGL_NO_CONTEXT);
  set_all ();
  EGLContext b = make (EGL_NO_CONTEXT);
  state ("b"), glEnable (GL_LIGHTING), glDisable (GL_LIGHTING), glEnable (GL_DEPTH_TEST), two ("b depth");
  current (a), state ("a again"), two ("a depth");
  glDisable (GL_DEPTH_TEST);
  current (b), state ("b again"), two ("b depth again");
  current (first), eglDestroyContext (dpy, a), current (first), eglDestroyContext (dpy, b);
}

static void shared (void) {
  EGLContext first = eglGetCurrentContext ();
  EGLContext a = make (EGL_NO_CONTEXT);
  GLuint t, list = glGenLists (1);
  unsigned char red[4] = { 255, 0, 0, 255 }, p[4];
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, red);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glNewList (list, GL_COMPILE), glClearColor (0, 0, 1, 1), glEndList ();
  EGLContext b = make (a);
  VAL ("enabled %d", glIsEnabled (GL_TEXTURE_2D));
  glBindTexture (GL_TEXTURE_2D, t), glEnable (GL_TEXTURE_2D);
  glViewport (0, 0, W, H), glColor3f (1, 1, 1), quad (-1, -1, 1, 1);
  glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  VAL ("texture from the other %d %d %d", p[0], p[1], p[2]);
  glCallList (list), glClear (GL_COLOR_BUFFER_BIT), glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  VAL ("list from the other %d %d %d", p[0], p[1], p[2]);
  current (first), eglDestroyContext (dpy, a);
  current (b);
  glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1), glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  VAL ("after the first is destroyed %d %d %d", p[0], p[1], p[2]);
  errors ("shared");
  current (first), eglDestroyContext (dpy, b);
}

/* The other context has objects of the same numbers: destroying one must leave them. */
static void destroyed_beside (void) {
  EGLContext first = eglGetCurrentContext ();
  unsigned char green[4] = { 0, 255, 0, 255 }, p[4];
  EGLContext ctx[2];
  GLuint t[2];
  for (int i = 0; i < 2; i++) {
    ctx[i] = make (EGL_NO_CONTEXT);
    glGenTextures (1, &t[i]), glBindTexture (GL_TEXTURE_2D, t[i]);
    glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, green);
    glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glEnable (GL_TEXTURE_2D), glViewport (0, 0, W, H), quad (-1, -1, 1, 1);
  }
  eglDestroyContext (dpy, ctx[0]);
  glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1), glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  VAL ("the one that stays %d %d %d", p[0], p[1], p[2]);
  errors ("destroyed_beside");
  current (first), eglDestroyContext (dpy, ctx[1]);
}

static void many (void) {
  EGLContext first = eglGetCurrentContext ();
  int good = 0;
  for (int i = 0; i < 200; i++) {
    EGLContext c = make (EGL_NO_CONTEXT);
    if (!c) break;
    unsigned char p[4];
    glEnable (GL_DEPTH_TEST), glViewport (0, 0, W, H), glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    glColor3f (0, 1, 0), quad (-1, -1, 1, 1);
    glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
    good += p[1] == 255 && glGetError () == 0;
    current (first), eglDestroyContext (dpy, c);
  }
  VAL ("made, drawn and destroyed %d", good);
}

static void ready (void) {
  if (dpy) return;
  EGLint id, count;
  dpy = eglGetCurrentDisplay (), surface = eglGetCurrentSurface (EGL_DRAW);
  eglQueryContext (dpy, eglGetCurrentContext (), EGL_CONFIG_ID, &id);
  const EGLint want[] = { EGL_CONFIG_ID, id, EGL_NONE };
  eglChooseConfig (dpy, want, &config, 1, &count);
}
static void run_recreated (void) { ready (), recreated (); }
static void run_side (void) { ready (), side_by_side (); }
static void run_shared (void) { ready (), shared (); }
static void run_destroyed (void) { ready (), destroyed_beside (); }
static void run_many (void) { ready (), many (); }

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "recreated", run_recreated }, { "side_by_side", run_side }, { "shared", run_shared }, { "destroyed_beside", run_destroyed }, { "many", run_many } };
  return probe_main (argc, argv, cases, 5, 0);
}
