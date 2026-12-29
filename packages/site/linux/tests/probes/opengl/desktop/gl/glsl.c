#include "probe.h"
#include "reset.h"
#include "glsl-cases.h"

/* The state the shaders read, set to what shows. */
static void state (void) {
  glMatrixMode (GL_PROJECTION), glOrtho (-1, 1, -1, 1, -1, 3), glMatrixMode (GL_MODELVIEW), glTranslatef (0.1f, 0.2f, 0), glRotatef (30, 0, 0, 1), glScalef (0.8f, 1.25f, 1);
  glMatrixMode (GL_TEXTURE), glTranslatef (0.3f, 0, 0), glMatrixMode (GL_MODELVIEW);
  const GLfloat c[] = { 0.1f, 0.6f, 0.9f, 1 }, p[] = { 0.3f, 0.4f, 0.5f, 1 };
  const GLdouble plane[] = { 0.2, 0.4, -0.6, 0.8 };
  glLightfv (GL_LIGHT0, GL_DIFFUSE, c), glLightfv (GL_LIGHT0, GL_POSITION, p), glLightf (GL_LIGHT0, GL_SPOT_CUTOFF, 40), glMaterialfv (GL_FRONT, GL_DIFFUSE, p), glMaterialfv (GL_BACK, GL_AMBIENT, c), glMaterialf (GL_FRONT, GL_SHININESS, 16);
  glLightModelfv (GL_LIGHT_MODEL_AMBIENT, p), glClipPlane (GL_CLIP_PLANE0, plane), glPointSize (4), glTexEnvfv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_COLOR, c);
  glTexGenfv (GL_S, GL_EYE_PLANE, p), glTexGenfv (GL_T, GL_OBJECT_PLANE, c), glFogfv (GL_FOG_COLOR, c), glFogf (GL_FOG_DENSITY, 0.4f), glFogf (GL_FOG_START, 0.25f), glFogf (GL_FOG_END, 2), glDepthRange (0.25, 0.75);
}

static void report (const char *what, GLuint object, void (APIENTRY *get) (GLuint, GLsizei, GLsizei *, GLchar *)) {
  char log[600] = "";
  get (object, sizeof log, NULL, log);
  for (char *p = log; *p; p++) if (*p == '\n') *p = ' ';
  VAL ("%s failed: %.160s", what, strstr (log, "rror") ? "error" : "no log");
  printf ("# %s\n", log);
}

static void run_one (void) {
  GLint ok = 0;
  GLuint fs = glCreateShader (GL_FRAGMENT_SHADER), program = glCreateProgram ();
  glShaderSource (fs, 1, &glsl_cases[probe_index].source, NULL), glCompileShader (fs), glGetShaderiv (fs, GL_COMPILE_STATUS, &ok);
  if (!ok) { report ("compile", fs, glGetShaderInfoLog); return; }
  glAttachShader (program, fs), glLinkProgram (program), glGetProgramiv (program, GL_LINK_STATUS, &ok);
  if (!ok) { report ("link", program, glGetProgramInfoLog); return; }
  state ();
  glUseProgram (program), glBegin (GL_QUADS), glVertex2f (-3, -3), glVertex2f (3, -3), glVertex2f (3, 3), glVertex2f (-3, 3), glEnd ();
  unsigned char px[4];
  glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
  VAL ("%d %d %d %d", px[0], px[1], px[2], px[3]);
  glUseProgram (0), glDeleteProgram (program), glDeleteShader (fs);
  glDepthRange (0, 1);
}

int main (int argc, char **argv) {
  static struct probe_case cases[sizeof glsl_cases / sizeof *glsl_cases];
  int n = sizeof glsl_cases / sizeof *glsl_cases;
  setvbuf (stdout, NULL, _IOLBF, 0);
  for (int i = 0; i < n; i++) cases[i].name = glsl_cases[i].id, cases[i].run = run_one;
  return probe_main (argc, argv, cases, n, reset_state);
}
