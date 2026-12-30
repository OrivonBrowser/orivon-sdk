#include "probe.h"
#include "reset.h"

/* A grid of quads with normals of a dome, so that every light term shows. */
static void dome (void) {
  for (int j = 0; j < 8; j++) {
    glBegin (GL_TRIANGLE_STRIP);
    for (int i = 0; i <= 8; i++)
      for (int k = 0; k < 2; k++) {
        float x = -1 + i * 0.25f, y = -1 + (j + k) * 0.25f, r = x * x + y * y, z = r < 1.9f ? sqrtf (1.9f - r) * 0.6f : 0;
        glNormal3f (x * 0.7f, y * 0.7f, z + 0.3f), glVertex3f (x * 0.95f, y * 0.95f, z * 0.5f);
      }
    glEnd ();
  }
}

static void reset_light (void) {
  const GLfloat b[] = { 0, 0, 0, 1 }, w[] = { 1, 1, 1, 1 }, a[] = { 0.2f, 0.2f, 0.2f, 1 }, d[] = { 0.8f, 0.8f, 0.8f, 1 }, pos[] = { 0, 0, 1, 0 }, dir[] = { 0, 0, -1 };
  for (int f = 0; f < 2; f++) {
    GLenum face = f ? GL_BACK : GL_FRONT;
    glMaterialfv (face, GL_AMBIENT, a), glMaterialfv (face, GL_DIFFUSE, d), glMaterialfv (face, GL_SPECULAR, b), glMaterialfv (face, GL_EMISSION, b), glMaterialf (face, GL_SHININESS, 0);
  }
  glLightfv (GL_LIGHT0, GL_AMBIENT, b), glLightfv (GL_LIGHT0, GL_DIFFUSE, w), glLightfv (GL_LIGHT0, GL_SPECULAR, w), glLightfv (GL_LIGHT0, GL_POSITION, pos);
  glLightfv (GL_LIGHT0, GL_SPOT_DIRECTION, dir), glLightf (GL_LIGHT0, GL_SPOT_CUTOFF, 180), glLightf (GL_LIGHT0, GL_SPOT_EXPONENT, 0);
  glLightf (GL_LIGHT0, GL_CONSTANT_ATTENUATION, 1), glLightf (GL_LIGHT0, GL_LINEAR_ATTENUATION, 0), glLightf (GL_LIGHT0, GL_QUADRATIC_ATTENUATION, 0);
  glLightModelfv (GL_LIGHT_MODEL_AMBIENT, a), glLightModeli (GL_LIGHT_MODEL_TWO_SIDE, 0), glLightModeli (GL_LIGHT_MODEL_LOCAL_VIEWER, 0), glLightModeli (GL_LIGHT_MODEL_COLOR_CONTROL, GL_SINGLE_COLOR);
}

#define LIT glEnable (GL_LIGHTING), glEnable (GL_LIGHT0)

static void shot (const char *tag) { begin_frame (), dome (), picture (tag); }

static void diffuse (void) {
  const GLfloat red[] = { 1, 0.2f, 0.1f, 1 }, pos[] = { 1, 1, 1, 0 }, amb[] = { 0.3f, 0.3f, 0.5f, 1 }, emit[] = { 0, 0.3f, 0, 1 };
  LIT;
  shot ("default");
  glLightfv (GL_LIGHT0, GL_POSITION, pos), glMaterialfv (GL_FRONT, GL_DIFFUSE, red), shot ("diffuse");
  glLightModelfv (GL_LIGHT_MODEL_AMBIENT, amb), glMaterialfv (GL_FRONT, GL_AMBIENT, amb), shot ("ambient");
  glMaterialfv (GL_FRONT, GL_EMISSION, emit), shot ("emission");
}

static void specular (void) {
  const GLfloat white[] = { 1, 1, 1, 1 }, pos[] = { 0.5f, 0.5f, 1, 0 };
  LIT;
  glLightfv (GL_LIGHT0, GL_POSITION, pos), glMaterialfv (GL_FRONT, GL_SPECULAR, white), glMaterialf (GL_FRONT, GL_SHININESS, 20), shot ("specular");
  glLightModeli (GL_LIGHT_MODEL_LOCAL_VIEWER, 1), shot ("localviewer");
  glLightModeli (GL_LIGHT_MODEL_COLOR_CONTROL, GL_SEPARATE_SPECULAR_COLOR), shot ("separate");
}

static void point_spot (void) {
  const GLfloat pos[] = { 0.3f, -0.3f, 1.2f, 1 }, dir[] = { -0.2f, 0.2f, -1 };
  LIT;
  glLightfv (GL_LIGHT0, GL_POSITION, pos), shot ("point");
  glLightf (GL_LIGHT0, GL_LINEAR_ATTENUATION, 0.5f), glLightf (GL_LIGHT0, GL_QUADRATIC_ATTENUATION, 0.3f), shot ("attenuation");
  glLightf (GL_LIGHT0, GL_LINEAR_ATTENUATION, 0), glLightf (GL_LIGHT0, GL_QUADRATIC_ATTENUATION, 0);
  glLightfv (GL_LIGHT0, GL_SPOT_DIRECTION, dir), glLightf (GL_LIGHT0, GL_SPOT_CUTOFF, 30), shot ("spot");
  glLightf (GL_LIGHT0, GL_SPOT_EXPONENT, 8), shot ("spotexp");
}

static void several (void) {
  const GLfloat p0[] = { 1, 0, 0.5f, 0 }, p1[] = { -1, 0.5f, 0.5f, 0 }, red[] = { 1, 0, 0, 1 }, blue[] = { 0, 0, 1, 1 };
  LIT;
  glEnable (GL_LIGHT1);
  glLightfv (GL_LIGHT0, GL_POSITION, p0), glLightfv (GL_LIGHT0, GL_DIFFUSE, red), glLightfv (GL_LIGHT1, GL_POSITION, p1), glLightfv (GL_LIGHT1, GL_DIFFUSE, blue), shot ("two_lights");
}

static void colormaterial (void) {
  LIT;
  glEnable (GL_COLOR_MATERIAL), glColor3f (0.1f, 0.9f, 0.2f), shot ("default_amb_diff");
  glColorMaterial (GL_FRONT, GL_EMISSION), glColor3f (0.3f, 0, 0.3f), shot ("emission");
  glColorMaterial (GL_FRONT, GL_AMBIENT), glColor3f (1, 1, 0), shot ("ambient");
  glColorMaterial (GL_FRONT, GL_SPECULAR), glMaterialf (GL_FRONT, GL_SHININESS, 5), glColor3f (1, 0, 0), shot ("specular");
  glColorMaterial (GL_FRONT_AND_BACK, GL_AMBIENT_AND_DIFFUSE);
}

static void twosided (void) {
  const GLfloat red[] = { 1, 0, 0, 1 }, green[] = { 0, 1, 0, 1 };
  LIT;
  glLightModeli (GL_LIGHT_MODEL_TWO_SIDE, 1), glMaterialfv (GL_FRONT, GL_DIFFUSE, red), glMaterialfv (GL_BACK, GL_DIFFUSE, green);
  glMatrixMode (GL_MODELVIEW), glScalef (-1, 1, 1), shot ("back");
  glLoadIdentity (), shot ("front");
}

static void rescale (void) {
  LIT;
  glScalef (0.9f, 0.9f, 0.3f), shot ("scaled");
  glEnable (GL_NORMALIZE), shot ("normalize");
  glDisable (GL_NORMALIZE), glEnable (GL_RESCALE_NORMAL), glLoadIdentity (), glScalef (0.9f, 0.9f, 0.9f), shot ("rescale");
}

/* What was set is what a query answers, with the other names of each call. */
static void queries (void) {
  const GLint iv[] = { 2147483647, 0, 0, 2147483647 };
  GLfloat f[4];
  GLint n[4];
  glLightf (GL_LIGHT1, GL_SPOT_CUTOFF, 45), glGetLightfv (GL_LIGHT1, GL_SPOT_CUTOFF, f), floats ("cutoff", f, 1);
  glLighti (GL_LIGHT1, GL_SPOT_EXPONENT, 3), glGetLightiv (GL_LIGHT1, GL_SPOT_EXPONENT, n), ints ("exponent", n, 1);
  glLightiv (GL_LIGHT1, GL_AMBIENT, iv), glGetLightfv (GL_LIGHT1, GL_AMBIENT, f), floats ("lightiv", f, 4);
  glGetLightfv (GL_LIGHT0, GL_DIFFUSE, f), floats ("light0d", f, 4);
  glGetLightfv (GL_LIGHT3, GL_DIFFUSE, f), floats ("light3d", f, 4);
  glMateriali (GL_FRONT, GL_SHININESS, 33), glGetMaterialfv (GL_FRONT, GL_SHININESS, f), floats ("shininess", f, 1);
  glMaterialiv (GL_BACK, GL_EMISSION, iv), glGetMaterialiv (GL_BACK, GL_EMISSION, n), ints ("emission", n, 4);
  glLightModelf (GL_LIGHT_MODEL_TWO_SIDE, 1), glGetIntegerv (GL_LIGHT_MODEL_TWO_SIDE, n), ints ("twoside", n, 1);
  glLightModeliv (GL_LIGHT_MODEL_AMBIENT, iv), glGetFloatv (GL_LIGHT_MODEL_AMBIENT, f), floats ("modelambient", f, 4);
  glLightModeli (GL_LIGHT_MODEL_TWO_SIDE, 0);
  GLfloat a[] = { 0.2f, 0.2f, 0.2f, 1 };
  glLightModelfv (GL_LIGHT_MODEL_AMBIENT, a);
}

static void fog (void) {
  const GLfloat blue[] = { 0, 0, 1, 1 };
  glMatrixMode (GL_PROJECTION), glOrtho (-1, 1, -1, 1, 0, 10), glMatrixMode (GL_MODELVIEW);
  glFogfv (GL_FOG_COLOR, blue), glEnable (GL_FOG);
  static const char *names[] = { "linear", "exp", "exp2" };
  static const GLint modes[] = { GL_LINEAR, GL_EXP, GL_EXP2 };
  glFogf (GL_FOG_START, 1), glFogf (GL_FOG_END, 8), glFogf (GL_FOG_DENSITY, 0.25f);
  for (int m = 0; m < 3; m++) {
    begin_frame (), glFogi (GL_FOG_MODE, modes[m]);
    for (int i = 0; i < 8; i++) glColor3f (1, 1, 0), glBegin (GL_QUADS), glVertex3f (-1 + i * 0.25f, -1, -i - 0.5f), glVertex3f (-0.75f + i * 0.25f, -1, -i - 0.5f), glVertex3f (-0.75f + i * 0.25f, 1, -i - 0.5f), glVertex3f (-1 + i * 0.25f, 1, -i - 0.5f), glEnd ();
    picture (names[m]);
  }
  glFogi (GL_FOG_COORD_SRC, GL_FOG_COORD), glFogi (GL_FOG_MODE, GL_LINEAR), glFogf (GL_FOG_START, 0), glFogf (GL_FOG_END, 1), begin_frame ();
  float c[] = { 0, 0.25f, 0.5f, 1 };
  const GLdouble dc = 0.75;
  for (int i = 0; i < 4; i++) glFogCoordf (c[i]), glRectf (-1 + i * 0.4f, -1, -0.7f + i * 0.4f, 0);
  glFogCoordfv (&c[2]), glRectf (-1, 0.1f, -0.7f, 1), glFogCoordd (dc), glRectf (-0.6f, 0.1f, -0.3f, 1), glFogCoorddv (&dc), glRectf (-0.2f, 0.1f, 0.1f, 1);
  picture ("coord");
  GLfloat f[4];
  glFogiv (GL_FOG_MODE, (const GLint[]) { GL_EXP2 }), glGetFloatv (GL_FOG_MODE, f), floats ("mode", f, 1);
  glGetFloatv (GL_FOG_COLOR, f), floats ("color", f, 4);
}

static void secondary (void) {
  glColor3f (0.2f, 0, 0), glSecondaryColor3f (0, 0.5f, 0), glEnable (GL_COLOR_SUM), quad (-1, -1, 0, 1);
  const GLfloat s[] = { 0, 0, 0.7f };
  const GLubyte ub[] = { 255, 255, 0 };
  glSecondaryColor3fv (s), quad (0, -1, 1, 0), glSecondaryColor3ubv (ub), quad (0, 0, 1, 1);
  picture ("colorsum");
  GLfloat f[4];
  glGetFloatv (GL_CURRENT_SECONDARY_COLOR, f), floats ("secondary", f, 3);
  glSecondaryColor3b (127, 0, -128), glGetFloatv (GL_CURRENT_SECONDARY_COLOR, f), floats ("secondaryb", f, 3);
}

static void reset_all (void) {
  glDisable (GL_COLOR_MATERIAL);
  reset_light ();
  glColorMaterial (GL_FRONT_AND_BACK, GL_AMBIENT_AND_DIFFUSE);
  reset_state ();
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "diffuse", diffuse }, { "specular", specular }, { "pointspot", point_spot }, { "two_lights", several },
    { "colormaterial", colormaterial }, { "twosided", twosided }, { "rescale", rescale }, { "lightquery", queries }, { "fog", fog }, { "secondary", secondary } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_all);
}
