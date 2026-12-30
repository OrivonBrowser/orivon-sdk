/* GLU: the quadrics, the projections, image scaling and mipmaps, the tessellator and NURBS. */
#include <GL/glu.h>
#include "probe.h"

#define CB void (*) (void)

static void view (void) {
  glMatrixMode (GL_PROJECTION), glLoadIdentity (), glOrtho (-2, 2, -2, 2, -4, 4);
  glMatrixMode (GL_MODELVIEW), glLoadIdentity (), glRotatef (30, 1, 1, 0);
}
static void plain (void) { glMatrixMode (GL_PROJECTION), glLoadIdentity (), glMatrixMode (GL_MODELVIEW), glLoadIdentity (); }

static int quadric_errors;
static void quadric_error (GLenum e) { quadric_errors += e != 0; }

static void quadrics (void) {
  GLUquadric *q = gluNewQuadric ();
  static const GLfloat at[] = { 1, 2, 3, 0 };
  view ();
  glEnable (GL_LIGHTING), glEnable (GL_LIGHT0), glEnable (GL_DEPTH_TEST), glLightfv (GL_LIGHT0, GL_POSITION, at);
  gluQuadricCallback (q, GLU_ERROR, (CB) quadric_error);
  gluQuadricNormals (q, GLU_SMOOTH), gluQuadricOrientation (q, GLU_OUTSIDE), gluQuadricDrawStyle (q, GLU_FILL);
  begin_frame (), gluSphere (q, 1.6, 16, 12), picture ("sphere");
  gluQuadricNormals (q, GLU_FLAT);
  begin_frame (), gluCylinder (q, 1.2, 0.6, 1.5, 16, 4), picture ("cylinder");
  gluQuadricNormals (q, GLU_NONE), glDisable (GL_LIGHTING), glColor3f (0, 1, 1);
  begin_frame (), gluDisk (q, 0.4, 1.8, 20, 3), picture ("disk");
  begin_frame (), gluPartialDisk (q, 0.4, 1.8, 20, 3, 30, 200), picture ("partial");
  gluQuadricDrawStyle (q, GLU_LINE), begin_frame (), gluDisk (q, 0.4, 1.8, 8, 2), picture ("lines");
  gluQuadricDrawStyle (q, GLU_SILHOUETTE), begin_frame (), gluCylinder (q, 1, 1, 1.5, 8, 2), picture ("silhouette");
  gluQuadricDrawStyle (q, GLU_POINT), glPointSize (3), begin_frame (), gluSphere (q, 1.6, 8, 6), picture ("points"), glPointSize (1);
  gluQuadricDrawStyle (q, GLU_FILL), gluQuadricTexture (q, GL_TRUE);
  GLuint t = checker ();
  glEnable (GL_TEXTURE_2D), glColor3f (1, 1, 1);
  begin_frame (), gluSphere (q, 1.6, 16, 12), picture ("textured");
  glDisable (GL_TEXTURE_2D), glDeleteTextures (1, &t);
  gluSphere (q, 1, 1, 0);
  VAL ("errors told %d", quadric_errors > 0);
  gluDeleteQuadric (q);
  glDisable (GL_DEPTH_TEST), glDisable (GL_LIGHT0), plain ();
  errors ("quadrics");
}

static void project (void) {
  GLdouble m[16], p[16], x, y, z, w;
  GLint v[4] = { 0, 0, 32, 32 };
  view ();
  glGetDoublev (GL_MODELVIEW_MATRIX, m), glGetDoublev (GL_PROJECTION_MATRIX, p);
  int ok = gluProject (0.5, 0.25, 1, m, p, v, &x, &y, &z);
  VAL ("project %d %.3f %.3f %.3f", ok, x, y, z);
  ok = gluUnProject (x, y, z, m, p, v, &x, &y, &z);
  VAL ("unproject %d %.3f %.3f %.3f", ok, x, y, z);
  ok = gluUnProject4 (16, 8, 0.25, 1, m, p, v, 0, 1, &x, &y, &z, &w);
  VAL ("unproject4 %d %.3f %.3f %.3f %.3f", ok, x, y, z, w);
  memset (m, 0, sizeof m);
  VAL ("singular %d", gluUnProject (1, 1, 0, m, m, v, &x, &y, &z));
  VAL ("error text %s|%s|%s", gluErrorString (GL_INVALID_ENUM), gluErrorString (GLU_INVALID_VALUE), gluErrorString (GLU_TESS_MISSING_BEGIN_POLYGON));
  VAL ("version %s", gluGetString (GLU_VERSION));
  VAL ("extensions %d", gluGetString (GLU_EXTENSIONS) != NULL);
  const GLubyte *list = (const GLubyte *) "GL_A GL_BB GL_C";
  VAL ("check %d %d %d", gluCheckExtension ((const GLubyte *) "GL_BB", list), gluCheckExtension ((const GLubyte *) "GL_B", list), gluCheckExtension ((const GLubyte *) "GL_C", list));
  plain ();
}

static void images (void) {
  unsigned char in[8 * 8 * 4], out[4 * 4 * 4];
  for (int i = 0; i < 64; i++) in[i * 4] = i * 4, in[i * 4 + 1] = 255 - i * 3, in[i * 4 + 2] = (i & 1) * 255, in[i * 4 + 3] = 255;
  int e = gluScaleImage (GL_RGBA, 8, 8, GL_UNSIGNED_BYTE, in, 4, 4, GL_UNSIGNED_BYTE, out);
  VAL ("scale %d %d %d %d %d %d", e, out[0], out[1], out[2], out[20], out[63]);
  VAL ("scale bad %d", gluScaleImage (GL_RGBA, -1, 8, GL_UNSIGNED_BYTE, in, 4, 4, GL_UNSIGNED_BYTE, out) == GLU_INVALID_VALUE);
  GLint w;
  GLuint t[3];
  glGenTextures (3, t);
  glBindTexture (GL_TEXTURE_2D, t[0]);
  VAL ("mip2d %d", gluBuild2DMipmaps (GL_TEXTURE_2D, GL_RGBA, 8, 8, GL_RGBA, GL_UNSIGNED_BYTE, in));
  glGetTexLevelParameteriv (GL_TEXTURE_2D, 3, GL_TEXTURE_WIDTH, &w), VAL ("level3 %d", w);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST_MIPMAP_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glEnable (GL_TEXTURE_2D), glColor3f (1, 1, 1), begin_frame (), quad (-.25f, -.25f, .25f, .25f), picture ("mip2d"), glDisable (GL_TEXTURE_2D);
  glBindTexture (GL_TEXTURE_2D, t[1]);
  VAL ("levels2d %d", gluBuild2DMipmapLevels (GL_TEXTURE_2D, GL_RGBA, 8, 8, GL_RGBA, GL_UNSIGNED_BYTE, 0, 0, 3, in));
  glGetTexLevelParameteriv (GL_TEXTURE_2D, 2, GL_TEXTURE_WIDTH, &w), VAL ("level2 %d", w);
  glBindTexture (GL_TEXTURE_1D, t[2]);
  VAL ("mip1d %d", gluBuild1DMipmaps (GL_TEXTURE_1D, GL_RGBA, 8, GL_RGBA, GL_UNSIGNED_BYTE, in));
  VAL ("levels1d %d", gluBuild1DMipmapLevels (GL_TEXTURE_1D, GL_RGBA, 8, GL_RGBA, GL_UNSIGNED_BYTE, 0, 0, 3, in));
  errors ("mip1d2d");
  VAL ("mip3d %d", gluBuild3DMipmaps (GL_TEXTURE_3D, GL_RGBA, 4, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, in));
  VAL ("levels3d %d", gluBuild3DMipmapLevels (GL_TEXTURE_3D, GL_RGBA, 4, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, 0, 0, 2, in));
  errors ("mip3d");
  glDeleteTextures (3, t);
}

static int tess_vertices, tess_combines, tess_edges, tess_errors;
static void tess_begin (GLenum mode) { glBegin (mode); }
static void tess_begin_data (GLenum mode, void *d) { VAL ("begin data %d %x", d ? *(int *) d : -1, mode); glBegin (mode); }
static void tess_vertex (const GLdouble *v) { tess_vertices++, glVertex3dv (v); }
static void tess_end (void) { glEnd (); }
static void tess_edge (GLboolean f) { tess_edges += f; }
static void tess_error (GLenum e) { tess_errors = (int) e; }
static void tess_combine (GLdouble at[3], void *v[4], GLfloat w[4], void **out) {
  static GLdouble made[8][3];
  memcpy (made[tess_combines % 8], at, sizeof made[0]), *out = made[tess_combines++ % 8];
  (void) v, (void) w;
}

static void tess (void) {
  static GLdouble star[5][3] = { { 0, .9, 0 }, { -.55, -.75, 0 }, { .85, .3, 0 }, { -.85, .3, 0 }, { .55, -.75, 0 } };
  static GLdouble hole[4][3] = { { -.2, -.1, 0 }, { -.2, .1, 0 }, { .2, .1, 0 }, { .2, -.1, 0 } };
  GLUtesselator *t = gluNewTess ();
  int data = 7;
  GLdouble d;
  glColor3f (1, .5f, 0);
  gluTessCallback (t, GLU_TESS_BEGIN, (CB) tess_begin), gluTessCallback (t, GLU_TESS_VERTEX, (CB) tess_vertex);
  gluTessCallback (t, GLU_TESS_END, (CB) tess_end), gluTessCallback (t, GLU_TESS_COMBINE, (CB) tess_combine);
  gluTessCallback (t, GLU_TESS_ERROR, (CB) tess_error);
  gluTessNormal (t, 0, 0, 1);
  static const GLenum rules[] = { GLU_TESS_WINDING_ODD, GLU_TESS_WINDING_NONZERO };
  for (int r = 0; r < 2; r++) {
    gluTessProperty (t, GLU_TESS_WINDING_RULE, rules[r]);
    gluGetTessProperty (t, GLU_TESS_WINDING_RULE, &d), VAL ("rule %d", (int) d);
    tess_vertices = tess_combines = 0;
    begin_frame ();
    gluTessBeginPolygon (t, &data);
    gluTessBeginContour (t);
    for (int i = 0; i < 5; i++) gluTessVertex (t, star[i], star[i]);
    gluTessEndContour (t);
    gluTessBeginContour (t);
    for (int i = 0; i < 4; i++) gluTessVertex (t, hole[i], hole[i]);
    gluTessEndContour (t);
    gluTessEndPolygon (t);
    picture (r ? "nonzero" : "odd");
    VAL ("vertices %d combined %d", tess_vertices, tess_combines);
  }
  gluTessProperty (t, GLU_TESS_BOUNDARY_ONLY, 1), gluTessCallback (t, GLU_TESS_EDGE_FLAG, (CB) tess_edge);
  begin_frame ();
  gluTessBeginPolygon (t, NULL), gluNextContour (t, GLU_EXTERIOR);
  for (int i = 0; i < 5; i++) gluTessVertex (t, star[i], star[i]);
  gluTessEndPolygon (t);
  picture ("boundary");
  gluTessProperty (t, GLU_TESS_BOUNDARY_ONLY, 0);
  tess_edges = 0;
  gluTessCallback (t, GLU_TESS_BEGIN_DATA, (CB) tess_begin_data);
  begin_frame ();
  gluBeginPolygon (t);
  for (int i = 0; i < 4; i++) gluTessVertex (t, hole[i], hole[i]);
  gluEndPolygon (t);
  picture ("oldstyle");
  VAL ("edges flagged %d", tess_edges);
  gluTessCallback (t, GLU_TESS_BEGIN_DATA, NULL);
  tess_errors = 0, gluTessEndPolygon (t);
  VAL ("error %d", tess_errors == GLU_TESS_MISSING_BEGIN_POLYGON);
  gluDeleteTess (t);
  errors ("tess");
}

static int nurbs_vertices, nurbs_begins, nurbs_errors;
static void n_begin (GLenum mode) { nurbs_begins++, glBegin (mode); }
static void n_vertex (const GLfloat *v) { nurbs_vertices++, glVertex3fv (v); }
static void n_end (void) { glEnd (); }
static void n_error (GLenum e) { (void) e, nurbs_errors++; }
static void n_begin_data (GLenum mode, void *d) { nurbs_begins += *(int *) d, glBegin (mode); }

static void nurbs (void) {
  static GLfloat knots[8] = { 0, 0, 0, 0, 1, 1, 1, 1 };
  static GLfloat curve[4][3] = { { -.8f, -.5f, 0 }, { -.3f, .9f, 0 }, { .3f, -.9f, 0 }, { .8f, .5f, 0 } };
  static GLfloat surface[4][4][3];
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++)
    surface[i][j][0] = -.9f + .6f * i, surface[i][j][1] = -.9f + .6f * j, surface[i][j][2] = i > 0 && i < 3 && j > 0 && j < 3 ? .6f : 0;
  static GLfloat rim[5][2] = { { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 1 }, { 0, 0 } };
  static GLfloat cut[5][2] = { { .25f, .25f }, { .25f, .75f }, { .75f, .75f }, { .75f, .25f }, { .25f, .25f } };
  GLUnurbs *n = gluNewNurbsRenderer ();
  GLfloat f, m[16], p[16];
  GLint v[4] = { 0, 0, 32, 32 };
  int data = 100;
  gluNurbsCallback (n, GLU_ERROR, (CB) n_error);
  gluNurbsProperty (n, GLU_SAMPLING_TOLERANCE, 8), gluNurbsProperty (n, GLU_DISPLAY_MODE, GLU_FILL);
  gluGetNurbsProperty (n, GLU_SAMPLING_TOLERANCE, &f), VAL ("tolerance %.0f", f);
  glColor3f (0, 1, 0);
  begin_frame ();
  gluBeginCurve (n), gluNurbsCurve (n, 8, knots, 3, &curve[0][0], 4, GL_MAP1_VERTEX_3), gluEndCurve (n);
  picture ("curve");
  begin_frame ();
  gluBeginSurface (n), gluNurbsSurface (n, 8, knots, 8, knots, 12, 3, &surface[0][0][0], 4, 4, GL_MAP2_VERTEX_3), gluEndSurface (n);
  picture ("surface");
  begin_frame ();
  gluBeginSurface (n), gluNurbsSurface (n, 8, knots, 8, knots, 12, 3, &surface[0][0][0], 4, 4, GL_MAP2_VERTEX_3);
  gluBeginTrim (n), gluPwlCurve (n, 5, &rim[0][0], 2, GLU_MAP1_TRIM_2), gluEndTrim (n);
  gluBeginTrim (n), gluPwlCurve (n, 5, &cut[0][0], 2, GLU_MAP1_TRIM_2), gluEndTrim (n);
  gluEndSurface (n);
  picture ("trimmed");
  glGetFloatv (GL_MODELVIEW_MATRIX, m), glGetFloatv (GL_PROJECTION_MATRIX, p);
  gluLoadSamplingMatrices (n, m, p, v);
  gluNurbsProperty (n, GLU_AUTO_LOAD_MATRIX, GL_FALSE), gluNurbsProperty (n, GLU_NURBS_MODE, GLU_NURBS_TESSELLATOR);
  gluNurbsCallback (n, GLU_NURBS_BEGIN, (CB) n_begin), gluNurbsCallback (n, GLU_NURBS_VERTEX, (CB) n_vertex), gluNurbsCallback (n, GLU_NURBS_END, (CB) n_end);
  begin_frame ();
  gluBeginSurface (n), gluNurbsSurface (n, 8, knots, 8, knots, 12, 3, &surface[0][0][0], 4, 4, GL_MAP2_VERTEX_3), gluEndSurface (n);
  picture ("tessellator");
  VAL ("begins %d vertices %d", nurbs_begins > 0, nurbs_vertices > 8);
  gluNurbsCallback (n, GLU_NURBS_BEGIN_DATA, (CB) n_begin_data), gluNurbsCallbackData (n, &data);
  nurbs_begins = 0;
  gluBeginCurve (n), gluNurbsCurve (n, 8, knots, 3, &curve[0][0], 4, GL_MAP1_VERTEX_3), gluEndCurve (n);
  VAL ("with data %d", nurbs_begins >= 100);
  gluNurbsCallbackDataEXT (n, &data);
  gluEndCurve (n);
  VAL ("errors %d", nurbs_errors > 0);
  gluDeleteNurbsRenderer (n);
  errors ("nurbs");
}

int main (int argc, char **argv) {
  static const struct probe_case list[] = { { "quadrics", quadrics }, { "project", project }, { "images", images }, { "tess", tess }, { "nurbs", nurbs } };
  return probe_main (argc, argv, list, 5, NULL);
}
