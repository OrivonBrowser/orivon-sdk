#include "probe.h"
#include "reset.h"

static void tri (void) {
  glBegin (GL_TRIANGLES);
  glColor3f (1, 0, 0), glVertex3f (-0.5f, -0.5f, 0), glColor3f (0, 1, 0), glVertex3f (0.5f, -0.5f, 0), glColor3f (0, 0, 1), glVertex3f (0, 0.6f, 0);
  glEnd ();
}

static void show (const char *tag, GLenum which) {
  GLfloat f[16];
  glGetFloatv (which, f), floats (tag, f, 16);
}

static void modelview (void) {
  glMatrixMode (GL_MODELVIEW);
  glTranslatef (0.2f, 0.1f, 0), glRotatef (30, 0, 0, 1), glScalef (1.2f, 0.8f, 1), tri (), picture ("trs");
  show ("mv", GL_MODELVIEW_MATRIX);
  glLoadIdentity (), glTranslated (-0.2, 0.3, 0), glRotated (45, 0, 1, 1), glScaled (0.8, 1.5, 1), begin_frame (), tri (), picture ("trsd");
  show ("mvd", GL_MODELVIEW_MATRIX);
  glPushMatrix (), glRotatef (90, 1, 0, 0), show ("pushed", GL_MODELVIEW_MATRIX), glPopMatrix (), show ("popped", GL_MODELVIEW_MATRIX);
  GLint depth; glGetIntegerv (GL_MODELVIEW_STACK_DEPTH, &depth); ints ("depth", &depth, 1);
}

static void projection (void) {
  glMatrixMode (GL_PROJECTION);
  glOrtho (-2, 2, -1, 1, -1, 1), show ("ortho", GL_PROJECTION_MATRIX);
  glLoadIdentity (), glFrustum (-1, 1, -1, 1, 1, 10), show ("frustum", GL_PROJECTION_MATRIX);
  glMatrixMode (GL_MODELVIEW), glTranslatef (0, 0, -2), tri (), picture ("frustum");
}

static void load_mult (void) {
  const GLfloat m[16] = { 1, 0, 0, 0, 0.5f, 1, 0, 0, 0, 0, 1, 0, 0.2f, -0.2f, 0, 1 };
  GLdouble d[16];
  for (int i = 0; i < 16; i++) d[i] = m[i];
  glLoadMatrixf (m), tri (), picture ("loadf"), show ("loadf", GL_MODELVIEW_MATRIX);
  glLoadMatrixd (d), glMultMatrixf (m), show ("multf", GL_MODELVIEW_MATRIX);
  glMultMatrixd (d), show ("multd", GL_MODELVIEW_MATRIX);
  glLoadTransposeMatrixf (m), show ("tloadf", GL_MODELVIEW_MATRIX);
  glLoadTransposeMatrixd (d), glMultTransposeMatrixf (m), show ("tmultf", GL_MODELVIEW_MATRIX);
  glMultTransposeMatrixd (d), show ("tmultd", GL_MODELVIEW_MATRIX);
  GLfloat tm[16];
  glGetFloatv (GL_TRANSPOSE_MODELVIEW_MATRIX, tm), floats ("transposed", tm, 16);
}

static void texture_matrix (void) {
  checker (), glEnable (GL_TEXTURE_2D);
  glMatrixMode (GL_TEXTURE), glTranslatef (0.25f, 0.5f, 0), glScalef (2, 2, 1), show ("tex", GL_TEXTURE_MATRIX);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT), glMatrixMode (GL_MODELVIEW), quad (-1, -1, 1, 1), picture ("texmatrix");
}

static void overflow (void) {
  glMatrixMode (GL_PROJECTION);
  for (int i = 0; i < 40; i++) glPushMatrix ();
  errors ("overflow");
  for (int i = 0; i < 40; i++) glPopMatrix ();
  errors ("underflow");
  GLint d; glGetIntegerv (GL_PROJECTION_STACK_DEPTH, &d); ints ("depth", &d, 1);
}

static void clip_planes (void) {
  const GLdouble eq[4] = { 1, 0.5, 0, 0 };
  GLdouble back[4];
  glClipPlane (GL_CLIP_PLANE0, eq), glEnable (GL_CLIP_PLANE0), quad (-1, -1, 1, 1), picture ("clip");
  glGetClipPlane (GL_CLIP_PLANE0, back);
  VAL ("plane %.2f %.2f %.2f %.2f", back[0], back[1], back[2], back[3]);
  const GLdouble eq2[4] = { 0, 1, 0, -0.25 };
  glClipPlane (GL_CLIP_PLANE1, eq2), glEnable (GL_CLIP_PLANE1), begin_frame (), quad (-1, -1, 1, 1), picture ("clip2");
}

static void viewport_depth (void) {
  glViewport (4, 8, 16, 12), quad (-1, -1, 1, 1), picture ("viewport");
  GLint v[4]; glGetIntegerv (GL_VIEWPORT, v), ints ("viewport", v, 4);
  glDepthRange (0.25, 0.75); GLfloat r[2]; glGetFloatv (GL_DEPTH_RANGE, r), floats ("range", r, 2);
  glViewport (0, 0, W, H), glEnable (GL_DEPTH_TEST), begin_frame (), glColor3f (1, 0, 0), quad (-1, -1, 1, 1);
  glDepthRange (0, 1), glColor3f (0, 1, 0), glDepthFunc (GL_LESS), quad (-1, -1, 0, 1), picture ("depthat"), glDepthFunc (GL_LESS);
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "modelview", modelview }, { "projection", projection }, { "loadmult", load_mult }, { "texmatrix", texture_matrix },
    { "stacks", overflow }, { "clip", clip_planes }, { "viewport", viewport_depth } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
