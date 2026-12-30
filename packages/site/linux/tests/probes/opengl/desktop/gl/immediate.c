#include "probe.h"
#include "reset.h"

static void clear_scissor (void) {
  glClearColor (0.2f, 0.4f, 0.6f, 0.8f), glClear (GL_COLOR_BUFFER_BIT); picture ("clear");
  glEnable (GL_SCISSOR_TEST), glScissor (4, 8, 12, 6), glClearColor (1, 0, 0, 1), glClear (GL_COLOR_BUFFER_BIT); picture ("scissor");
  glDisable (GL_SCISSOR_TEST), glColorMask (0, 1, 0, 1), glClearColor (1, 1, 1, 1), glClear (GL_COLOR_BUFFER_BIT); picture ("colormask");
  glColorMask (1, 1, 1, 1), glClearDepth (0.5), glClearStencil (3), glClearAccum (0, 0, 0, 0), glClearIndex (2), glClear (GL_DEPTH_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
  glClearDepth (1), glClearStencil (0);
}

/* WebGL 2 reads no depth or stencil: what Linux answers here is a limit of the tab. */
static void depth_read (void) {
  glClearDepth (0.5), glClearStencil (3), glClear (GL_DEPTH_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
  GLfloat d; GLint s;
  glReadPixels (1, 1, 1, 1, GL_DEPTH_COMPONENT, GL_FLOAT, &d); floats ("depth", &d, 1);
  glReadPixels (1, 1, 1, 1, GL_STENCIL_INDEX, GL_INT, &s); ints ("stencil", &s, 1);
  glClearDepth (1), glClearStencil (0);
}

static void shapes (GLenum mode) {
  static const float p[][2] = { { -0.9f, -0.9f }, { 0.1f, -0.8f }, { -0.7f, 0.2f }, { 0.3f, 0.1f }, { -0.2f, 0.9f }, { 0.8f, 0.7f }, { 0.9f, -0.3f }, { 0.5f, -0.9f } };
  GLint model;
  glGetIntegerv (GL_SHADE_MODEL, &model);
  const int smooth = model == GL_SMOOTH;
  /* A quad strip of convex quads, so that either cut covers the same pixels. */
  static const float q[][2] = { { -0.9f, -0.6f }, { -0.9f, 0.6f }, { -0.3f, -0.7f }, { -0.3f, 0.7f }, { 0.3f, -0.6f }, { 0.3f, 0.5f }, { 0.9f, -0.8f }, { 0.9f, 0.8f } };
  const float (*v)[2] = mode == GL_QUAD_STRIP ? q : p;
  glBegin (mode);
  for (int i = 0; i < 8; i++) {
    /* A quad strip is cut into triangles along either diagonal (the specification leaves it open): its smooth colours are
     * a plane over the positions, which both cuts draw alike. */
    if (mode == GL_QUAD_STRIP && smooth) glColor3f (0.5f + v[i][0] * 0.5f, 0.5f + v[i][1] * 0.5f, 0.2f);
    else glColor3f ((i & 1) ? 1.f : 0.2f, (i & 2) ? 1.f : 0.2f, (i & 4) ? 1.f : 0.2f);
    glVertex2f (v[i][0], v[i][1]);
  }
  glEnd ();
}

static void primitives (void) {
  static const GLenum modes[] = { GL_POINTS, GL_LINES, GL_LINE_STRIP, GL_LINE_LOOP, GL_TRIANGLES, GL_TRIANGLE_STRIP, GL_TRIANGLE_FAN, GL_QUADS, GL_QUAD_STRIP, GL_POLYGON };
  static const char *names[] = { "points", "lines", "linestrip", "lineloop", "triangles", "tristrip", "trifan", "quads", "quadstrip", "polygon" };
  for (int m = 0; m < 10; m++) {
    begin_frame ();
    glPointSize (m == 0 ? 3 : 1);
    shapes (modes[m]);
    picture (names[m]);
  }
  glPointSize (1);
}

static void flat_shade (void) {
  static const GLenum modes[] = { GL_TRIANGLES, GL_TRIANGLE_STRIP, GL_TRIANGLE_FAN, GL_QUADS, GL_QUAD_STRIP, GL_POLYGON, GL_LINES };
  static const char *names[] = { "f_tri", "f_tristrip", "f_trifan", "f_quads", "f_quadstrip", "f_polygon", "f_lines" };
  glShadeModel (GL_FLAT);
  for (int m = 0; m < 7; m++) begin_frame (), shapes (modes[m]), picture (names[m]);
}

/* Flat colours through arrays and a list, and several primitives in one list, which is drawn as one. */
static void flat_arrays (void) {
  static const GLenum modes[] = { GL_TRIANGLES, GL_QUADS, GL_QUAD_STRIP, GL_POLYGON };
  static const float p[][2] = { { -0.9f, -0.9f }, { 0.1f, -0.8f }, { -0.7f, 0.2f }, { 0.3f, 0.1f }, { -0.2f, 0.9f }, { 0.8f, 0.7f }, { 0.9f, -0.3f }, { 0.5f, -0.9f } };
  static const float c[][3] = { { 1, 0, 0 }, { 0, 1, 0 }, { 0, 0, 1 }, { 1, 1, 0 }, { 0, 1, 1 }, { 1, 0, 1 }, { 1, 1, 1 }, { .5f, .5f, .5f } };
  static const GLushort order[] = { 0, 1, 2, 3, 4, 5, 6, 7 };
  char name[24];
  glShadeModel (GL_FLAT);
  glVertexPointer (2, GL_FLOAT, 0, p), glColorPointer (3, GL_FLOAT, 0, c);
  glEnableClientState (GL_VERTEX_ARRAY), glEnableClientState (GL_COLOR_ARRAY);
  for (int m = 0; m < 4; m++) {
    snprintf (name, sizeof name, "arrays%d", m), begin_frame (), glDrawArrays (modes[m], 0, 8), picture (name);
    snprintf (name, sizeof name, "elements%d", m), begin_frame (), glDrawElements (modes[m], 8, GL_UNSIGNED_SHORT, order), picture (name);
  }
  glDisableClientState (GL_VERTEX_ARRAY), glDisableClientState (GL_COLOR_ARRAY);
  GLuint list = glGenLists (1);
  glShadeModel (GL_SMOOTH);
  glNewList (list, GL_COMPILE);
  shapes (GL_QUADS), shapes (GL_POLYGON), shapes (GL_QUAD_STRIP);
  glEndList ();
  glShadeModel (GL_FLAT), begin_frame (), glCallList (list), picture ("list_flat");
  glShadeModel (GL_SMOOTH), begin_frame (), glCallList (list), picture ("list_smooth");
  glShadeModel (GL_FLAT), begin_frame (), glCallList (list), picture ("list_flat_again");
  glDeleteLists (list, 1);
}

/* Every vertex and colour type draws the same two boxes. */
static void vertex_types (void) {
  glOrtho (0, 32, 0, 32, -10, 10);
  const GLshort s2[] = { 1, 1 }, s3[] = { 9, 1, 0 }, s4[] = { 9, 9, 0, 1 };
  const GLint i2[] = { 1, 9 };
  glBegin (GL_QUADS);
  glColor3ub (255, 0, 0), glVertex2sv (s2), glVertex3sv (s3), glVertex4sv (s4), glVertex2iv (i2);
  glColor3b (0, 127, 0), glVertex2i (11, 1), glVertex3i (19, 1, 0), glVertex4i (19, 9, 0, 1), glVertex2s (11, 9);
  glColor3us (0, 0, 65535), glVertex2d (21, 1), glVertex3d (29, 1, 0), glVertex4d (29, 9, 0, 1), glVertex2f (21, 9);
  glColor3s (32767, 32767, 0), glVertex3f (1, 11, 0), glVertex3s (9, 11, 0), glVertex4f (9, 19, 0, 1), glVertex4s (1, 19, 0, 1);
  const GLfloat f2[] = { 11, 11 }, f3[] = { 19, 11, 0 }, f4[] = { 19, 19, 0, 1 };
  const GLdouble d2[] = { 11, 19 };
  glColor3ui (0xffffffffu, 0, 0xffffffffu), glVertex2fv (f2), glVertex3fv (f3), glVertex4fv (f4), glVertex2dv (d2);
  const GLdouble d3[] = { 21, 11, 0 }, d4[] = { 29, 11, 0, 1 };
  const GLint i3[] = { 29, 19, 0 }, i4[] = { 21, 19, 0, 1 };
  glColor3i (0, 2147483647, 2147483647), glVertex3dv (d3), glVertex4dv (d4), glVertex3iv (i3), glVertex4iv (i4);
  glEnd ();
  picture ("vertex");
}

static void swatch (int k) {
  float x = (float) (k % 8) * 4, y = (float) (k / 8) * 4;
  glRectf (x, y, x + 3, y + 3);
}

static void color_types (void) {
  glOrtho (0, 32, 0, 32, -1, 1);
  const GLbyte b[] = { 100, 50, 25, 127 };
  const GLubyte ub[] = { 200, 100, 50, 255 };
  const GLshort s[] = { 30000, 15000, 7000, 32767 };
  const GLushort us[] = { 60000, 30000, 15000, 65535 };
  const GLint i[] = { 2000000000, 1000000000, 500000000, 2147483647 };
  const GLuint ui[] = { 4000000000u, 2000000000u, 1000000000u, 4294967295u };
  const GLfloat f[] = { 0.9f, 0.5f, 0.1f, 1 };
  const GLdouble d[] = { 0.1, 0.5, 0.9, 1 };
  int k = 0;
#define C(name, a) glColor3##name (a[0], a[1], a[2]), swatch (k++), glColor3##name##v (a), swatch (k++), glColor4##name (a[0], a[1], a[2], a[3]), swatch (k++), glColor4##name##v (a), swatch (k++)
  C (b, b); C (ub, ub); C (s, s); C (us, us); C (i, i); C (ui, ui); C (f, f); C (d, d);
#undef C
  picture ("color");
  GLfloat now[4];
  glColor4ub (51, 102, 153, 204), glGetFloatv (GL_CURRENT_COLOR, now); floats ("current", now, 4);
  glColor3b (-128, 0, 127), glGetFloatv (GL_CURRENT_COLOR, now); floats ("signed", now, 4);
}

static void rects (void) {
  const GLfloat a[] = { -0.9f, -0.9f }, c[] = { -0.5f, -0.5f };
  const GLdouble da[] = { -0.4, -0.4 }, dc[] = { 0.0, 0.0 };
  glRectf (-1, 0.5f, -0.6f, 0.9f), glRectfv (a, c), glRectd (0.1, 0.1, 0.4, 0.4), glRectdv (da, dc);
  glOrtho (0, 32, 0, 32, -1, 1);
  const GLint ia[] = { 20, 2 }, ic[] = { 24, 6 };
  const GLshort sa[] = { 26, 2 }, sc[] = { 30, 6 };
  glRecti (20, 10, 24, 14), glRectiv (ia, ic), glRects (26, 10, 30, 14), glRectsv (sa, sc);
  picture ("rect");
}

/* Mesa keeps the size of an earlier, longer coordinate through a draw, against the specification's (s, 0, 0, 1): each
 * swatch begins from a zero coordinate, so both give the same. */
static void marked (int k) {
  swatch (k);
  glTexCoord4f (0, 0, 0, 1);
}

static void texcoord_types (void) {
  checker ();
  glEnable (GL_TEXTURE_2D);
  glOrtho (0, 32, 0, 32, -1, 1);
  const GLshort s[] = { 1, 1, 0, 1 };
  const GLint i[] = { 1, 1, 0, 1 };
  const GLfloat f[] = { 0.6f, 0.6f, 0, 1 };
  const GLdouble d[] = { 0.3, 0.9, 0, 1 };
  int k = 0;
#define T(t, a) glTexCoord1##t (a[0]), marked (k++), glTexCoord2##t (a[0], a[1]), marked (k++), glTexCoord3##t (a[0], a[1], a[2]), marked (k++), glTexCoord4##t (a[0], a[1], a[2], a[3]), marked (k++), \
  glTexCoord1##t##v (a), marked (k++), glTexCoord2##t##v (a), marked (k++), glTexCoord3##t##v (a), marked (k++), glTexCoord4##t##v (a), marked (k++)
  T (s, s); T (i, i); T (f, f); T (d, d);
#undef T
  picture ("texcoord");
  glActiveTexture (GL_TEXTURE1);
  begin_frame (), k = 0;
#define M(t, a) glMultiTexCoord1##t (GL_TEXTURE0, a[0]), marked (k++), glMultiTexCoord2##t (GL_TEXTURE0, a[0], a[1]), marked (k++), glMultiTexCoord3##t (GL_TEXTURE0, a[0], a[1], a[2]), marked (k++), glMultiTexCoord4##t (GL_TEXTURE0, a[0], a[1], a[2], a[3]), marked (k++), \
  glMultiTexCoord1##t##v (GL_TEXTURE0, a), marked (k++), glMultiTexCoord2##t##v (GL_TEXTURE0, a), marked (k++), glMultiTexCoord3##t##v (GL_TEXTURE0, a), marked (k++), glMultiTexCoord4##t##v (GL_TEXTURE0, a), marked (k++)
  M (s, s); M (i, i); M (f, f); M (d, d);
#undef M
  picture ("multitexcoord");
}

static void normals_index (void) {
  GLfloat n[4];
  const GLbyte b[] = { 0, 127, 0 };
  const GLshort s[] = { 32767, 0, 0 };
  const GLint i[] = { 0, 0, 2147483647 };
  const GLfloat f[] = { 0.25f, 0.5f, 0.75f };
  const GLdouble d[] = { 0.5, 0.25, 0.125 };
#define N(t, a) glNormal3##t (a[0], a[1], a[2]), glGetFloatv (GL_CURRENT_NORMAL, n), floats ("normal" #t, n, 3), glNormal3##t##v (a), glGetFloatv (GL_CURRENT_NORMAL, n), floats ("normal" #t "a", n, 3)
  N (b, b); N (s, s); N (i, i); N (f, f); N (d, d);
#undef N
  const GLubyte ub = 4; const GLshort is = 5; const GLint ii = 6; const GLfloat fi = 7; const GLdouble di = 8;
  GLfloat idx;
#define I(t, a) glIndex##t (a), glGetFloatv (GL_CURRENT_INDEX, &idx), floats ("index" #t, &idx, 1), glIndex##t##v (&a), glGetFloatv (GL_CURRENT_INDEX, &idx), floats ("index" #t "v", &idx, 1)
  I (ub, ub); I (s, is); I (i, ii); I (f, fi); I (d, di);
#undef I
  glIndexMask (0xf), glIndexi (1);
  GLboolean e; glEdgeFlag (GL_FALSE), glGetBooleanv (GL_EDGE_FLAG, &e); VAL ("edge %d", e);
  const GLboolean t = GL_TRUE; glEdgeFlagv (&t), glGetBooleanv (GL_EDGE_FLAG, &e); VAL ("edgev %d", e);
}

static void cull_face (void) {
  glEnable (GL_CULL_FACE);
  glBegin (GL_TRIANGLES);
  glVertex2f (-0.9f, -0.9f), glVertex2f (-0.1f, -0.9f), glVertex2f (-0.5f, 0.9f);
  glVertex2f (0.9f, -0.9f), glVertex2f (0.1f, -0.9f), glVertex2f (0.5f, 0.9f);
  glEnd ();
  picture ("cull_back");
  begin_frame (), glCullFace (GL_FRONT), glBegin (GL_QUADS), glVertex2f (-0.9f, -0.9f), glVertex2f (-0.1f, -0.9f), glVertex2f (-0.1f, 0.9f), glVertex2f (-0.9f, 0.9f), glEnd (), picture ("cull_front");
  begin_frame (), glCullFace (GL_BACK), glFrontFace (GL_CW), quad (-0.5f, -0.5f, 0.5f, 0.5f), picture ("front_cw");
  begin_frame (), glCullFace (GL_FRONT_AND_BACK), quad (-0.5f, -0.5f, 0.5f, 0.5f), picture ("cull_both");
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "clear", clear_scissor }, { "primitives", primitives }, { "flat", flat_shade }, { "flat_arrays", flat_arrays }, { "vertex", vertex_types },
    { "color", color_types }, { "rect", rects }, { "texcoord", texcoord_types }, { "normal", normals_index }, { "cull", cull_face }, { "depthread", depth_read } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
