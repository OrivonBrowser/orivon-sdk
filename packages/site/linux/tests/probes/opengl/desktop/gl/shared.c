/* An object that one context deletes while another of its share group, or a vertex array object, still has it: it lives
 * until nobody points at it. New objects are made after each delete, to take the memory of one that was freed. */
#include "probe.h"

static EGLContext first, a, b;
static void current (EGLContext c) { eglMakeCurrent (eglGetCurrentDisplay (), eglGetCurrentSurface (EGL_DRAW), eglGetCurrentSurface (EGL_DRAW), c); }

static void share (void) {
  EGLDisplay dpy = eglGetCurrentDisplay ();
  EGLConfig config;
  EGLint n, id;
  eglQueryContext (dpy, eglGetCurrentContext (), EGL_CONFIG_ID, &id);
  const EGLint want[] = { EGL_CONFIG_ID, id, EGL_NONE };
  eglChooseConfig (dpy, want, &config, 1, &n);
  first = eglGetCurrentContext ();
  a = eglCreateContext (dpy, config, EGL_NO_CONTEXT, NULL);
  b = eglCreateContext (dpy, config, a, NULL);
}
static void unshare (void) {
  current (first);
  eglDestroyContext (eglGetCurrentDisplay (), a), eglDestroyContext (eglGetCurrentDisplay (), b);
}

static void churn (void) {
  GLuint t[64], u[64];
  static unsigned char junk[256];
  memset (junk, 0x5a, sizeof junk);
  glGenTextures (64, t), glGenBuffers (64, u);
  for (int i = 0; i < 64; i++) glBindBuffer (GL_ARRAY_BUFFER, u[i]), glBufferData (GL_ARRAY_BUFFER, sizeof junk, junk, GL_STATIC_DRAW);
  glBindBuffer (GL_ARRAY_BUFFER, 0);
}

static void texture (void) {
  share ();
  current (a);
  GLuint t = checker ();
  current (b);
  glViewport (0, 0, W, H), glBindTexture (GL_TEXTURE_2D, t), glEnable (GL_TEXTURE_2D), quad (-1, -1, 1, 1), picture ("before");
  current (a);
  glDeleteTextures (1, &t);
  churn ();
  current (b);
  VAL ("is %d", glIsTexture (t));
  glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1), picture ("bound still");
  GLuint next;
  glGenTextures (1, &next), glBindTexture (GL_TEXTURE_2D, next);
  glBindTexture (GL_TEXTURE_2D, 0), glDisable (GL_TEXTURE_2D);
  current (a), glDeleteTextures (1, &next);
  unshare ();
}

static const GLfloat corners[] = { -1, -1, 1, -1, 1, 1, -1, 1 };
static const unsigned short order[] = { 0, 1, 2, 0, 2, 3 };
static void fill (GLuint names[2]) {
  glGenBuffers (2, names);
  glBindBuffer (GL_ARRAY_BUFFER, names[0]), glBufferData (GL_ARRAY_BUFFER, sizeof corners, corners, GL_STATIC_DRAW);
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, names[1]), glBufferData (GL_ELEMENT_ARRAY_BUFFER, sizeof order, order, GL_STATIC_DRAW);
}
static void elements (const char *tag) {
  glViewport (0, 0, W, H), glClear (GL_COLOR_BUFFER_BIT), glColor3f (0, 1, 0);
  glDrawElements (GL_TRIANGLES, 6, GL_UNSIGNED_SHORT, 0);
  picture (tag);
}

static void buffer (void) {
  share ();
  current (a);
  GLuint u[2];
  fill (u);
  glBindBuffer (GL_ARRAY_BUFFER, 0), glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, 0);
  current (b);
  glBindBuffer (GL_ARRAY_BUFFER, u[0]), glVertexPointer (2, GL_FLOAT, 0, 0), glEnableClientState (GL_VERTEX_ARRAY);
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, u[1]);
  elements ("before");
  current (a), glDeleteBuffers (2, u), churn ();
  current (b);
  elements ("bound still");
  glDisableClientState (GL_VERTEX_ARRAY), glBindBuffer (GL_ARRAY_BUFFER, 0), glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, 0);
  unshare ();
}

static void arrays (void) {
  GLuint v, u[2];
  glGenVertexArrays (1, &v), glBindVertexArray (v);
  fill (u);
  glVertexPointer (2, GL_FLOAT, 0, 0), glEnableClientState (GL_VERTEX_ARRAY);
  glBindVertexArray (0);
  glBindBuffer (GL_ARRAY_BUFFER, 0);
  glDeleteBuffers (2, u), churn ();
  glBindVertexArray (v);
  elements ("vertex array");
  glBindVertexArray (0);
  glDeleteVertexArrays (1, &v);
  glDeleteBuffers (1, u);
}

static void stack (void) {
  GLuint u[2];
  fill (u);
  glVertexPointer (2, GL_FLOAT, 0, 0), glEnableClientState (GL_VERTEX_ARRAY);
  glPushClientAttrib (GL_CLIENT_VERTEX_ARRAY_BIT);
  glDisableClientState (GL_VERTEX_ARRAY);
  glBindBuffer (GL_ARRAY_BUFFER, 0), glDeleteBuffers (1, u), churn ();
  errors ("deleted");
  glPopClientAttrib ();
  errors ("pop");
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, u[1]);
  errors ("bind");
  elements ("popped");
  glDisableClientState (GL_VERTEX_ARRAY), glBindBuffer (GL_ARRAY_BUFFER, 0), glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, 0);
}

static void renderbuffer (void) {
  share ();
  current (a);
  GLuint r;
  glGenRenderbuffers (1, &r), glBindRenderbuffer (GL_RENDERBUFFER, r), glRenderbufferStorage (GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, 8, 4);
  current (b), glBindRenderbuffer (GL_RENDERBUFFER, r);
  current (a), glDeleteRenderbuffers (1, &r), churn ();
  current (b);
  GLint w = -1, h = -1;
  glGetRenderbufferParameteriv (GL_RENDERBUFFER, GL_RENDERBUFFER_WIDTH, &w), glGetRenderbufferParameteriv (GL_RENDERBUFFER, GL_RENDERBUFFER_HEIGHT, &h);
  VAL ("is %d size %d %d", glIsRenderbuffer (r), w, h);
  glBindRenderbuffer (GL_RENDERBUFFER, 0);
  unshare ();
}

static const struct probe_case cases[] = { { "texture", texture }, { "buffer", buffer }, { "arrays", arrays }, { "stack", stack }, { "renderbuffer", renderbuffer } };
int main (int argc, char **argv) { return probe_main (argc, argv, cases, 5, NULL); }
