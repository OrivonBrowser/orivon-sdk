/* The cases of cases.h (gen.mjs), in an EGL pbuffer of 32x32. Each prints the pixels its program drew and the names
 * of the program's own uniforms. Built for this computer (Mesa: the judge), for a tab, and with -DNATIVE_GL4ES over
 * gl4es on this computer's OpenGL ES, to look into a failure. Arguments name cases; none runs all. */
#define GL_GLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GL/gl.h>
#include <GL/glext.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "cases.h"

#define SIZE 32

#ifdef NATIVE_GL4ES
void initialize_gl4es (void);
void set_getprocaddress (void *(*) (const char *));
#endif

static const GLfloat v4[4][4] = { { 0.3f, 0.7f, -0.45f, 0.9f }, { 0.15f, -0.8f, 0.55f, 0.25f }, { 0.6f, 0.2f, 0.4f, 0.8f }, { -0.2f, 0.5f, 0.35f, 0.65f } };

static GLuint made[4];
static int nmade;

static GLuint texture (GLenum target, GLenum unit) {
  GLubyte px[4 * 4 * 4 * 4];
  for (int i = 0; i < 64; i++) px[i * 4] = (GLubyte) (i % 16 * 16), px[i * 4 + 1] = (GLubyte) (255 - i % 16 * 12), px[i * 4 + 2] = (GLubyte) ((i + i / 4) & 1 ? 255 : 64), px[i * 4 + 3] = (GLubyte) (255 - i * 3);
  GLuint t;
  glActiveTexture (unit), glGenTextures (1, &t), glBindTexture (target, t);
  glTexParameteri (target, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (target, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  if (target == GL_TEXTURE_1D) glTexImage1D (target, 0, GL_RGBA8, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  else if (target == GL_TEXTURE_3D) glTexImage3D (target, 0, GL_RGBA8, 4, 4, 2, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  else if (target == GL_TEXTURE_CUBE_MAP)
    for (int f = 0; f < 6; f++) { for (int i = 0; i < 16; i++) px[i * 4] = (GLubyte) (f * 40 + i); glTexImage2D (GL_TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, GL_RGBA8, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px); }
  else glTexImage2D (target, 0, GL_RGBA8, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glActiveTexture (GL_TEXTURE0);
  return made[nmade++] = t;
}

static void depth_texture (GLenum target) {
  GLfloat px[16];
  for (int i = 0; i < 16; i++) px[i] = 0.5f;
  GLuint t;
  glGenTextures (1, &t), glBindTexture (target, t);
  made[nmade++] = t;
  glTexParameteri (target, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (target, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexParameteri (target, GL_TEXTURE_COMPARE_MODE, GL_COMPARE_R_TO_TEXTURE), glTexParameteri (target, GL_TEXTURE_COMPARE_FUNC, GL_LEQUAL);
  if (target == GL_TEXTURE_1D) glTexImage1D (target, 0, GL_DEPTH_COMPONENT24, 4, 0, GL_DEPTH_COMPONENT, GL_FLOAT, px);
  else glTexImage2D (target, 0, GL_DEPTH_COMPONENT24, 4, 4, 0, GL_DEPTH_COMPONENT, GL_FLOAT, px);
}

/* Every value a built-in uniform can show, each different. */
static void state (void) {
  glMatrixMode (GL_PROJECTION), glLoadIdentity (), glOrtho (-1, 1, -1, 1, -1, 3);
  for (int u = 0; u < 2; u++) glActiveTexture (GL_TEXTURE0 + u), glMatrixMode (GL_TEXTURE), glLoadIdentity (), glTranslatef (0.3f + 0.2f * u, 0.1f, 0), glScalef (1, 0.5f + u, 1);
  glActiveTexture (GL_TEXTURE0), glMatrixMode (GL_MODELVIEW), glLoadIdentity (), glTranslatef (0.1f, 0.2f, 0), glRotatef (30, 0, 0, 1), glScalef (0.8f, 1.25f, 1);
  const GLdouble p0[] = { 0.2, 0.4, -0.6, 0.8 }, p2[] = { -0.1, 0.3, 0.5, -0.7 };
  glClipPlane (GL_CLIP_PLANE0, p0), glClipPlane (GL_CLIP_PLANE2, p2);
  for (int u = 0; u < 2; u++) {
    glActiveTexture (GL_TEXTURE0 + u), glTexEnvfv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_COLOR, v4[2 + u]);
    for (int i = 0; i < 4; i++) glTexGenfv (GL_S + i, GL_EYE_PLANE, v4[(i + u) % 4]), glTexGenfv (GL_S + i, GL_OBJECT_PLANE, v4[(i + u + 1) % 4]);
  }
  glActiveTexture (GL_TEXTURE0);
  for (int l = 0; l < 2; l++) {
    GLenum n = GL_LIGHT0 + l;
    glLightfv (n, GL_AMBIENT, v4[l]), glLightfv (n, GL_DIFFUSE, v4[l + 1]), glLightfv (n, GL_SPECULAR, v4[l + 2]), glLightfv (n, GL_POSITION, v4[2]);
    glLightfv (n, GL_SPOT_DIRECTION, v4[1]), glLightf (n, GL_SPOT_EXPONENT, 3 + l), glLightf (n, GL_SPOT_CUTOFF, 30 + 10 * l);
    glLightf (n, GL_CONSTANT_ATTENUATION, 0.5f), glLightf (n, GL_LINEAR_ATTENUATION, 0.25f), glLightf (n, GL_QUADRATIC_ATTENUATION, 0.125f);
  }
  const GLfloat fe[] = { 0.1f, 0.2f, 0.05f, 1 }, be[] = { 0.05f, 0.1f, 0.3f, 1 };
  glMaterialfv (GL_FRONT, GL_EMISSION, fe), glMaterialfv (GL_BACK, GL_EMISSION, be);
  glMaterialfv (GL_FRONT, GL_AMBIENT, v4[2]), glMaterialfv (GL_BACK, GL_AMBIENT, v4[3]), glMaterialfv (GL_FRONT, GL_DIFFUSE, v4[0]), glMaterialfv (GL_BACK, GL_DIFFUSE, v4[1]);
  glMaterialfv (GL_FRONT, GL_SPECULAR, v4[3]), glMaterialfv (GL_BACK, GL_SPECULAR, v4[2]), glMaterialf (GL_FRONT, GL_SHININESS, 16), glMaterialf (GL_BACK, GL_SHININESS, 48);
  glLightModelfv (GL_LIGHT_MODEL_AMBIENT, v4[3]);
  glPointSize (4), glPointParameterf (GL_POINT_SIZE_MIN, 0.25f), glPointParameterf (GL_POINT_SIZE_MAX, 1.5f), glPointParameterf (GL_POINT_FADE_THRESHOLD_SIZE, 2);
  const GLfloat att[] = { 0.5f, 0.25f, 0.75f };
  glPointParameterfv (GL_POINT_DISTANCE_ATTENUATION, att);
  glFogfv (GL_FOG_COLOR, v4[1]), glFogf (GL_FOG_DENSITY, 0.4f), glFogf (GL_FOG_START, 0.25f), glFogf (GL_FOG_END, 2);
  glDepthRange (0.25, 0.75);
}

static void values (GLuint program) {
  GLint n = 0;
  glGetProgramiv (program, GL_ACTIVE_UNIFORMS, &n);
  char names[24][64];
  int kept = 0;
  for (int i = 0; i < n && kept < 24; i++) {
    char name[64]; GLint size; GLenum type;
    glGetActiveUniform (program, i, sizeof name, NULL, &size, &type, name);
    if (!strncmp (name, "gl_", 3) || !strncmp (name, "_gl4es", 6)) continue;
    char *bracket = strchr (name, '[');
    if (bracket) *bracket = 0;
    strcpy (names[kept++], name);
    GLint at = glGetUniformLocation (program, name);
    if (at < 0) { printf ("VAL no location %s\n", name); continue; }
    GLfloat m[16];
    for (int k = 0; k < 16; k++) m[k] = (float) (k * 3 % 7) / 8;
    switch (type) {
      case GL_FLOAT: glUniform1f (at, 0.5f); break;
      case GL_FLOAT_VEC2: glUniform2fv (at, 1, v4[0]); break;
      case GL_FLOAT_VEC3: glUniform3fv (at, 1, v4[1]); break;
      case GL_FLOAT_VEC4: glUniform4fv (at, 1, v4[2]); break;
      case GL_INT: case GL_BOOL: glUniform1i (at, 3); break;
      case GL_INT_VEC2: case GL_BOOL_VEC2: glUniform2i (at, 1, 2); break;
      case GL_FLOAT_MAT2: glUniformMatrix2fv (at, 1, GL_FALSE, m); break;
      case GL_FLOAT_MAT3: glUniformMatrix3fv (at, 1, GL_FALSE, m); break;
      case GL_FLOAT_MAT4: glUniformMatrix4fv (at, 1, GL_FALSE, m); break;
      case GL_FLOAT_MAT2x3: glUniformMatrix2x3fv (at, 1, GL_FALSE, m); break;
      case GL_FLOAT_MAT3x2: glUniformMatrix3x2fv (at, 1, GL_TRUE, m); break;
      case GL_FLOAT_MAT2x4: glUniformMatrix2x4fv (at, 1, GL_FALSE, m); break;
      case GL_FLOAT_MAT4x2: glUniformMatrix4x2fv (at, 1, GL_TRUE, m); break;
      case GL_FLOAT_MAT3x4: glUniformMatrix3x4fv (at, 1, GL_FALSE, m); break;
      case GL_FLOAT_MAT4x3: glUniformMatrix4x3fv (at, 1, GL_TRUE, m); break;
      default: glUniform1i (at, 0); break; /* samplers */
    }
  }
  qsort (names, kept, sizeof names[0], (int (*) (const void *, const void *)) strcmp);
  printf ("VAL uniforms");
  for (int i = 0; i < kept; i++) printf (" %s", names[i]);
  printf ("\n");
}

static void quad (float s, int clockwise) {
  const float at[4][2] = { { -1, -1 }, { 1, -1 }, { 1, 1 }, { -1, 1 } };
  glBegin (GL_QUADS);
  for (int i = 0; i < 4; i++) {
    int k = clockwise ? 3 - i : i;
    glTexCoord2f ((at[k][0] + 1) / 2, (at[k][1] + 1) / 2), glMultiTexCoord2f (GL_TEXTURE1, 0.5f, 0.25f), glVertex2f (at[k][0] * s, at[k][1] * s);
  }
  glEnd ();
}

static GLuint shader (GLenum kind, const char *source) {
  GLuint s = glCreateShader (kind);
  GLint ok = 0;
  char log[900] = "";
  glShaderSource (s, 1, &source, NULL), glCompileShader (s), glGetShaderiv (s, GL_COMPILE_STATUS, &ok);
  if (ok) return s;
  glGetShaderInfoLog (s, sizeof log, NULL, log);
  for (char *p = log; *p; p++) if (*p == '\n') *p = ' ';
  printf ("VAL compile failed\n# %s\n", log);
  glDeleteShader (s);
  return 0;
}

static void identity (void) {
  for (int u = 0; u < 2; u++) glActiveTexture (GL_TEXTURE0 + u), glMatrixMode (GL_TEXTURE), glLoadIdentity ();
  glActiveTexture (GL_TEXTURE0), glMatrixMode (GL_PROJECTION), glLoadIdentity (), glMatrixMode (GL_MODELVIEW), glLoadIdentity ();
  glDepthRange (0, 1);
}

static void assembly (int c) {
  const GLenum kind[] = { GL_VERTEX_PROGRAM_ARB, GL_FRAGMENT_PROGRAM_ARB };
  const char *source[] = { glsl_cases[c].vs, glsl_cases[c].fs };
  GLuint made_[2];
  glViewport (0, 0, SIZE, SIZE), glClearColor (0, 0, 0, 1), glClear (GL_COLOR_BUFFER_BIT), identity ();
  glGenProgramsARB (2, made_);
  for (int i = 0; i < 2; i++) {
    glBindProgramARB (kind[i], made_[i]), glProgramStringARB (kind[i], GL_PROGRAM_FORMAT_ASCII_ARB, (GLsizei) strlen (source[i]), source[i]);
    glEnable (kind[i]);
  }
  glProgramLocalParameter4fARB (GL_VERTEX_PROGRAM_ARB, 0, 0.8f, 0.6f, 0.4f, 1);
  quad (1, 0);
  unsigned char px[4];
  glReadPixels (8, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
  printf ("VAL %d %d %d %d\n", px[0], px[1], px[2], px[3]);
  GLenum e = glGetError ();
  if (e) printf ("VAL error %04x\n", e);
  glDisable (kind[0]), glDisable (kind[1]), glDeleteProgramsARB (2, made_);
}

static void run (int c) {
  int mode = glsl_cases[c].mode;
  if (mode == 15) { assembly (c); return; }
  GLuint program = glCreateProgram (), vs = 0, fs = 0;
  if (glsl_cases[c].vs && !(vs = shader (GL_VERTEX_SHADER, glsl_cases[c].vs))) return;
  if (glsl_cases[c].fs && !(fs = shader (GL_FRAGMENT_SHADER, glsl_cases[c].fs))) return;
  if (vs) glAttachShader (program, vs);
  if (fs) glAttachShader (program, fs);
  GLint ok = 0;
  glLinkProgram (program), glGetProgramiv (program, GL_LINK_STATUS, &ok);
  if (!ok) {
    char log[900] = "";
    glGetProgramInfoLog (program, sizeof log, NULL, log);
    for (char *p = log; *p; p++) if (*p == '\n') *p = ' ';
    printf ("VAL link failed\n# %s\n", log);
    return;
  }
  glViewport (0, 0, SIZE, SIZE), glClearColor (0, 0, 0, 1), glClearDepth (1), glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  if (mode < 9) texture (GL_TEXTURE_2D, GL_TEXTURE0); /* one kind of texture to a unit */
  if (mode == 9) texture (GL_TEXTURE_1D, GL_TEXTURE0);
  if (mode == 10) texture (GL_TEXTURE_CUBE_MAP, GL_TEXTURE0);
  if (mode == 11) texture (GL_TEXTURE_3D, GL_TEXTURE0);
  if (mode == 12) depth_texture (GL_TEXTURE_2D);
  if (mode == 13) depth_texture (GL_TEXTURE_1D);
  if (mode == 14) texture (GL_TEXTURE_RECTANGLE_ARB, GL_TEXTURE0);
  state ();
  glUseProgram (program), values (program);
  glColor4f (0.8f, 0.4f, 0.2f, 0.6f), glSecondaryColor3f (0.1f, 0.2f, 0.3f), glFogCoordf (0.5f), glNormal3f (0.6f, 0, 0.8f), glTexCoord2f (0.6f, 0.1f);
  GLint a = glGetAttribLocation (program, "a"), b = glGetAttribLocation (program, "b");
  if (a >= 0) glVertexAttrib2f (a, 0.25f, 0.5f);
  if (b >= 0) glVertexAttrib3f (b, 0.75f, 0, 0);
  float s = mode >= 4 && mode <= 8 ? 1 : 4;
  if (mode >= 4 && mode <= 8) identity ();
  if (mode == 3) {
    glUseProgram (0), identity (), glEnable (GL_DEPTH_TEST), glColor3f (1, 0, 0), quad (1, 0), glUseProgram (program), glColor3f (1, 1, 1);
  }
  if (mode == 16) glEnable (GL_ALPHA_TEST), glAlphaFunc (GL_GREATER, 0.4f);
  if (mode == 5) { const GLdouble left[] = { 1, 0, 0, 0 }; glClipPlane (GL_CLIP_PLANE0, left), glEnable (GL_CLIP_PLANE0); }
  if (mode == 6) glEnable (GL_VERTEX_PROGRAM_TWO_SIDE);
  if (mode == 7) glEnable (GL_TEXTURE_2D), glTexEnvi (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE);
  if (mode == 8) { const GLfloat blue[] = { 0, 0, 1, 1 }; glEnable (GL_FOG), glFogi (GL_FOG_MODE, GL_LINEAR), glFogfv (GL_FOG_COLOR, blue), glFogf (GL_FOG_START, 0), glFogf (GL_FOG_END, 2); }
  if (mode == 2) {
    identity (), glEnable (GL_POINT_SPRITE), glPointSize (16), glPointParameterf (GL_POINT_SIZE_MAX, 64), glPointParameterf (GL_POINT_SIZE_MIN, 0);
    const GLfloat none[] = { 1, 0, 0 };
    glPointParameterfv (GL_POINT_DISTANCE_ATTENUATION, none);
    glBegin (GL_POINTS), glVertex2f (0, 0), glEnd ();
  } else quad (s, mode == 1 || mode == 6);
  unsigned char px[2][4];
  glReadPixels (mode == 2 ? 12 : 8, mode == 2 ? 20 : 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px[0]);
  glReadPixels (mode == 2 ? 20 : 24, mode == 2 ? 12 : 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px[1]);
  printf ("VAL %d %d %d %d\nVAL %d %d %d %d\n", px[0][0], px[0][1], px[0][2], px[0][3], px[1][0], px[1][1], px[1][2], px[1][3]);
  glDisable (GL_ALPHA_TEST), glDisable (GL_DEPTH_TEST), glDisable (GL_CLIP_PLANE0), glDisable (GL_VERTEX_PROGRAM_TWO_SIDE), glDisable (GL_TEXTURE_2D), glDisable (GL_FOG), glDisable (GL_POINT_SPRITE);
  GLenum e;
  for (int i = 0; i < 4 && (e = glGetError ()); i++) printf ("VAL error %04x\n", e);
  glUseProgram (0), glDeleteProgram (program);
  glDeleteTextures (nmade, made), nmade = 0;
  if (vs) glDeleteShader (vs);
  if (fs) glDeleteShader (fs);
  identity ();
}

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  PFNEGLGETPLATFORMDISPLAYEXTPROC get = (PFNEGLGETPLATFORMDISPLAYEXTPROC) eglGetProcAddress ("eglGetPlatformDisplayEXT");
  EGLDisplay dpy = get (0x31DD, EGL_DEFAULT_DISPLAY, NULL);
  EGLint major, minor, count;
#ifdef NATIVE_GL4ES
  EGLenum api = EGL_OPENGL_ES_API; EGLint bit = EGL_OPENGL_ES2_BIT, version = 3;
#else
  EGLenum api = EGL_OPENGL_API; EGLint bit = EGL_OPENGL_BIT, version = 0;
#endif
  if (!eglInitialize (dpy, &major, &minor) || !eglBindAPI (api)) return 2;
  EGLConfig config;
  const EGLint want[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, bit, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_DEPTH_SIZE, 24, EGL_NONE };
  if (!eglChooseConfig (dpy, want, &config, 1, &count) || count != 1) return 3;
  const EGLint size[] = { EGL_WIDTH, SIZE, EGL_HEIGHT, SIZE, EGL_NONE };
  const EGLint es[] = { EGL_CONTEXT_MAJOR_VERSION, version, EGL_NONE };
  EGLSurface surface = eglCreatePbufferSurface (dpy, config, size);
  EGLContext ctx = eglCreateContext (dpy, config, EGL_NO_CONTEXT, version ? es : NULL);
  if (!ctx || !eglMakeCurrent (dpy, surface, surface, ctx)) return 4;
#ifdef NATIVE_GL4ES
  set_getprocaddress ((void *(*) (const char *)) eglGetProcAddress);
  initialize_gl4es ();
#endif
  int n = sizeof glsl_cases / sizeof *glsl_cases;
  for (int i = 0; i < n; i++) {
    int wanted = argc < 2;
    for (int a = 1; a < argc; a++) wanted |= !strcmp (argv[a], glsl_cases[i].id);
    if (!wanted) continue;
    printf ("CASE %s\n", glsl_cases[i].id);
    run (i);
  }
  printf ("done\n");
  return 0;
}
