/* Lit curved surfaces, by GLU's NURBS and by the evaluators with GL_AUTO_NORMAL: a shiny material shows a bright spot. */
#include "probe.h"
#include "reset.h"
#include <GL/glu.h>

static GLfloat points[4][4][3];

static void shiny (void) {
  static const GLfloat diffuse[] = { 0.7f, 0.7f, 0.7f, 1 }, specular[] = { 1, 1, 1, 1 }, shininess[] = { 100 };
  for (int u = 0; u < 4; u++) for (int v = 0; v < 4; v++) {
    points[u][v][0] = 2 * (u - 1.5f), points[u][v][1] = 2 * (v - 1.5f);
    points[u][v][2] = (u == 1 || u == 2) && (v == 1 || v == 2) ? 3 : -3;
  }
  glMaterialfv (GL_FRONT, GL_DIFFUSE, diffuse), glMaterialfv (GL_FRONT, GL_SPECULAR, specular), glMaterialfv (GL_FRONT, GL_SHININESS, shininess);
  glEnable (GL_LIGHTING), glEnable (GL_LIGHT0), glEnable (GL_DEPTH_TEST), glEnable (GL_AUTO_NORMAL), glEnable (GL_NORMALIZE);
  glMatrixMode (GL_PROJECTION), glLoadIdentity (), gluPerspective (45, 1, 3, 8);
  glMatrixMode (GL_MODELVIEW), glLoadIdentity (), glTranslatef (0, 0, -5), glRotatef (330, 1, 0, 0), glScalef (0.5f, 0.5f, 0.5f);
}

static void nurbs (void) {
  static GLfloat knots[8] = { 0, 0, 0, 0, 1, 1, 1, 1 };
  GLUnurbsObj *n = gluNewNurbsRenderer ();
  shiny ();
  gluNurbsProperty (n, GLU_SAMPLING_TOLERANCE, 25), gluNurbsProperty (n, GLU_DISPLAY_MODE, GLU_FILL);
  gluBeginSurface (n), gluNurbsSurface (n, 8, knots, 8, knots, 4 * 3, 3, &points[0][0][0], 4, 4, GL_MAP2_VERTEX_3), gluEndSurface (n);
  picture ("nurbs");
  gluDeleteNurbsRenderer (n);
}

static void mesh (void) {
  shiny ();
  glMap2f (GL_MAP2_VERTEX_3, 0, 1, 12, 4, 0, 1, 3, 4, &points[0][0][0]), glEnable (GL_MAP2_VERTEX_3);
  glMapGrid2f (20, 0, 1, 20, 0, 1), glEvalMesh2 (GL_FILL, 0, 20, 0, 20);
  picture ("mesh"), glDisable (GL_MAP2_VERTEX_3);
}

static void grid (const char *tag, int spec_only) {
  static const GLfloat black[] = { 0, 0, 0, 1 }, white[] = { 1, 1, 1, 1 };
  shiny ();
  if (spec_only) glMaterialfv (GL_FRONT, GL_DIFFUSE, black), glMaterialfv (GL_FRONT, GL_AMBIENT, black);
  glMap2f (GL_MAP2_VERTEX_3, 0, 1, 12, 4, 0, 1, 3, 4, &points[0][0][0]), glEnable (GL_MAP2_VERTEX_3);
  glMapGrid2f (20, 0, 1, 20, 0, 1), glEvalMesh2 (GL_FILL, 0, 20, 0, 20), glDisable (GL_MAP2_VERTEX_3);
  picture (tag);
}
static void speconly (void) { grid ("speconly", 1); }
int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "nurbs", nurbs }, { "mesh", mesh }, { "speconly", speconly } };
  return probe_main (argc, argv, cases, 3, reset_state);
}
