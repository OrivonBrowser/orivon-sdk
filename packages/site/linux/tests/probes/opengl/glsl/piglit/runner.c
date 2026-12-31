/* runner <tests.txt> <part> <parts> [first]: Piglit's GLSL tests over desktop OpenGL 2.1: "glslparsertest" (a shader alone, which must
   compile or must not) and the commands of "shader_runner" the 1.10 and 1.20 tests are written in. A test it has no command
   for is said as "skip". The file holds every test after a line "@@@ name"; bundle.py writes it. One line a test. */
#define GL_GLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <GL/gl.h>
#include <GL/glext.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define W 250
#define H 250
static char why[4000];
static GLuint program; static float (*unused);
static int has (const char *line, const char *word) { return !strncmp (line, word, strlen (word)); }
static GLuint shader (GLenum kind, const char *text, const char *version, int *ok) {
  const char *parts[2] = { strstr (text, "#version") ? "" : version, text }; GLint done = 0;
  GLuint s = glCreateShader (kind); glShaderSource (s, 2, parts, NULL); glCompileShader (s); glGetShaderiv (s, GL_COMPILE_STATUS, &done);
  if (!done) { int n = 0; glGetShaderInfoLog (s, 600, &n, why); why[n < 0 ? 0 : n] = 0; }
  *ok = done; return s;
}
static int floats (const char *s, float *out, int most) {
  int n = 0;
  while (n < most) { while (*s == ' ' || *s == '\t' || *s == '(' || *s == ',' || *s == ')') s++; char *end; float f = strtof (s, &end); if (end == s) break; out[n++] = f; s = end; }
  return n;
}
static void quad (float x, float y, float w, float h, int tex) {
  float v[16] = { x, y, 0, 1, x + w, y, 0, 1, x, y + h, 0, 1, x + w, y + h, 0, 1 }, t[16] = { 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1 };
  glVertexPointer (4, GL_FLOAT, 0, v); glEnableClientState (GL_VERTEX_ARRAY);
  if (tex) { glTexCoordPointer (4, GL_FLOAT, 0, t); glEnableClientState (GL_TEXTURE_COORD_ARRAY); }
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4); glDisableClientState (GL_VERTEX_ARRAY); glDisableClientState (GL_TEXTURE_COORD_ARRAY);
}
static int probe (int x, int y, int w, int h, const float *want, int n) {
  static unsigned char p[W * H * 4];
  if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > W || y + h > H) return -1;
  glReadPixels (x, y, w, h, GL_RGBA, GL_UNSIGNED_BYTE, p);
  for (int i = 0; i < w * h; i++) for (int c = 0; c < n; c++) {
    float wanted = want[c] < 0 ? 0 : want[c] > 1 ? 1 : want[c];
    if (!(fabsf (p[i * 4 + c] / 255.f - wanted) <= 0.0118f)) { snprintf (why, sizeof why, "at %d %d wanted %.2f %.2f %.2f %.2f is %.2f %.2f %.2f %.2f", x + i % w, y + i / w, want[0], want[1], want[2], n > 3 ? want[3] : 1, p[i * 4] / 255., p[i * 4 + 1] / 255., p[i * 4 + 2] / 255., p[i * 4 + 3] / 255.); return 0; }
  }
  return 1;
}
static int uniform (const char *s) {
  char type[32], name[256]; int used; if (sscanf (s, "%31s %255s%n", type, name, &used) != 2) return -1;
  float v[64]; int n = floats (s + used, v, 64), at = glGetUniformLocation (program, name); GLint i[16]; for (int k = 0; k < 16; k++) i[k] = k < n ? (GLint) v[k] : 0;
  int c, r;
  if (!strcmp (type, "float")) glUniform1f (at, v[0]);
  else if (!strcmp (type, "vec2")) glUniform2fv (at, 1, v); else if (!strcmp (type, "vec3")) glUniform3fv (at, 1, v); else if (!strcmp (type, "vec4")) glUniform4fv (at, 1, v);
  else if (!strcmp (type, "int")) glUniform1i (at, i[0]); else if (!strcmp (type, "ivec2")) glUniform2iv (at, 1, i); else if (!strcmp (type, "ivec3")) glUniform3iv (at, 1, i); else if (!strcmp (type, "ivec4")) glUniform4iv (at, 1, i);
  else if (sscanf (type, "mat%dx%d", &c, &r) == 2 || (sscanf (type, "mat%d", &c) == 1 && (r = c))) {
    if (n != c * r) return -1;
    switch (c * 10 + r) {
      case 22: glUniformMatrix2fv (at, 1, 0, v); break; case 33: glUniformMatrix3fv (at, 1, 0, v); break; case 44: glUniformMatrix4fv (at, 1, 0, v); break;
      case 23: glUniformMatrix2x3fv (at, 1, 0, v); break; case 24: glUniformMatrix2x4fv (at, 1, 0, v); break; case 32: glUniformMatrix3x2fv (at, 1, 0, v); break;
      case 34: glUniformMatrix3x4fv (at, 1, 0, v); break; case 42: glUniformMatrix4x2fv (at, 1, 0, v); break; case 43: glUniformMatrix4x3fv (at, 1, 0, v); break;
    }
  } else return -1;
  return 1;
}
static void rgbw (int unit) {
  static unsigned char p[8 * 8 * 4];
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { int k = (y > 3) * 2 + (x > 3); unsigned char *q = p + (y * 8 + x) * 4; q[0] = k == 0 || k == 3 ? 255 : 0; q[1] = k == 1 || k == 3 ? 255 : 0; q[2] = k > 1 ? 255 : 0; q[3] = 255; }
  GLuint t; glGenTextures (1, &t); glActiveTexture (GL_TEXTURE0 + unit); glBindTexture (GL_TEXTURE_2D, t); glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 8, 8, 0, GL_RGBA, GL_UNSIGNED_BYTE, p);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST); glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST); glEnable (GL_TEXTURE_2D); glActiveTexture (GL_TEXTURE0);
}
/* 1 passed, 0 failed, -1 it holds a command this has not. */
static int commands (char *test, int linked) {
  int any = 0, link_said = 0; float v[20], clear[4] = { 0 };
  for (char *line = strtok (test, "\n"); line; line = strtok (NULL, "\n")) {
    while (*line == ' ' || *line == '\t') line++;
    if (!*line || *line == '#') continue;
    int ok = 1;
    if (has (line, "link error")) { if (linked) { snprintf (why, sizeof why, "linked, though it must not"); return 0; } return 1; }
    if (!linked) return 0;
    if (has (line, "link success")) link_said = 1;
    else if (has (line, "clear color")) { floats (line + 11, clear, 4); glClearColor (clear[0], clear[1], clear[2], clear[3]); }
    else if (!strcmp (line, "clear")) glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    else if (!strcmp (line, "ortho")) { glMatrixMode (GL_PROJECTION); glLoadIdentity (); glOrtho (0, W, 0, H, -1, 1); glMatrixMode (GL_MODELVIEW); glLoadIdentity (); }
    else if (has (line, "draw rect tex")) { if (floats (line + 13, v, 8) != 8) return -1; quad (v[0], v[1], v[2], v[3], 1); }
    else if (has (line, "draw rect ortho")) { if (floats (line + 15, v, 4) != 4) return -1; quad (-1 + 2 * v[0] / W, -1 + 2 * v[1] / H, 2 * v[2] / W, 2 * v[3] / H, 0); }
    else if (has (line, "draw rect ")) { if (floats (line + 10, v, 4) != 4) return -1; quad (v[0], v[1], v[2], v[3], 0); }
    else if (has (line, "probe rect rgba")) { if (floats (line + 15, v, 8) != 8) return -1; ok = probe (v[0], v[1], v[2], v[3], v + 4, 4); any = 1; }
    else if (has (line, "probe all rgba")) { floats (line + 14, v, 4); ok = probe (0, 0, W, H, v, 4); any = 1; }
    else if (has (line, "probe all rgb")) { floats (line + 13, v, 3); ok = probe (0, 0, W, H, v, 3); any = 1; }
    else if (has (line, "relative probe rgba")) { floats (line + 19, v, 6); ok = probe (v[0] * W, v[1] * H, 1, 1, v + 2, 4); any = 1; }
    else if (has (line, "relative probe rgb")) { floats (line + 18, v, 5); ok = probe (v[0] * W, v[1] * H, 1, 1, v + 2, 3); any = 1; }
    else if (has (line, "probe rgba")) { floats (line + 10, v, 6); ok = probe (v[0], v[1], 1, 1, v + 2, 4); any = 1; }
    else if (has (line, "probe rgb ")) { floats (line + 9, v, 5); ok = probe (v[0], v[1], 1, 1, v + 2, 3); any = 1; }
    else if (has (line, "uniform ")) ok = uniform (line + 8);
    else if (has (line, "texture rgbw ")) rgbw (atoi (line + 13));
    else return -1;
    if (ok <= 0) return ok;
  }
  return any || link_said ? 1 : -1;
}
static char *section (char *text, const char *name) {
  char *at = strstr (text, name); if (!at) return NULL;
  at = strchr (at, '\n'); if (!at) return NULL;
  at++; char *end = strstr (at, "\n["); size_t n = end && at[0] != '[' ? (size_t) (end - at) + 1 : at[0] == '[' ? 0 : strlen (at);
  char *out = malloc (n + 1); memcpy (out, at, n); out[n] = 0; return out;
}
static int runner (char *text) {
  const char *version = strstr (text, "GLSL >= 1.20") ? "#version 120\n" : "#version 110\n"; int ok = 1, linked = 0;
  if (strstr (text, "\n[vertex data]")) return -1;
  char *vs = section (text, "[vertex shader]"), *fs = section (text, "[fragment shader]"), *test = section (text, "[test]");
  if (strstr (text, "[vertex shader passthrough]")) vs = strdup ("void main() { gl_Position = gl_Vertex; }");
  if (!test) return -1;
  program = glCreateProgram (); GLuint a = 0, b = 0;
  if (vs) { a = shader (GL_VERTEX_SHADER, vs, version, &ok); glAttachShader (program, a); }
  if (ok && fs) { b = shader (GL_FRAGMENT_SHADER, fs, version, &ok); glAttachShader (program, b); }
  if (ok) { glLinkProgram (program); glGetProgramiv (program, GL_LINK_STATUS, &linked); if (!linked) { int n = 0; glGetProgramInfoLog (program, 600, &n, why); why[n < 0 ? 0 : n] = 0; } }
  if (linked) glUseProgram (program);
  glMatrixMode (GL_PROJECTION); glLoadIdentity (); glMatrixMode (GL_MODELVIEW); glLoadIdentity (); glClearColor (0, 0, 0, 0); glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  int r = commands (test, linked);
  glUseProgram (0); glDeleteProgram (program); if (a) glDeleteShader (a); if (b) glDeleteShader (b);
  free (vs); free (fs); free (test); return r;
}
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0); (void) unused;
  FILE *f = fopen (argv[1], "rb"); int part = atoi (argv[2]), parts = atoi (argv[3]), first = argc > 4 ? atoi (argv[4]) : 0, number = 0; if (!f) { perror (argv[1]); return 1; }
  fseek (f, 0, SEEK_END); long size = ftell (f); rewind (f); char *all = malloc (size + 1); all[fread (all, 1, size, f)] = 0;
  EGLDisplay d = eglGetDisplay (EGL_DEFAULT_DISPLAY); EGLConfig c; EGLint n; eglInitialize (d, NULL, NULL); eglBindAPI (EGL_OPENGL_API);
  eglChooseConfig (d, (EGLint[]) { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_BIT, EGL_RED_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_DEPTH_SIZE, 24, EGL_NONE }, &c, 1, &n);
  EGLSurface s = eglCreatePbufferSurface (d, c, (EGLint[]) { EGL_WIDTH, W, EGL_HEIGHT, H, EGL_NONE }); EGLContext x = eglCreateContext (d, c, EGL_NO_CONTEXT, NULL);
  if (!eglMakeCurrent (d, s, s, x)) { printf ("no context %x\n", eglGetError ()); return 1; }
  glViewport (0, 0, W, H); printf ("on %s\n", glGetString (GL_VERSION));
  for (char *at = strstr (all, "@@@ "), *next; at; at = next) {
    next = strstr (at + 4, "\n@@@ "); if (next) { *next = 0; next++; }
    if (number++ % parts != part || number <= first) continue;
    char *name = at + 4, *text = strchr (name, '\n'); if (!text) continue;
    *text++ = 0; *why = 0; fprintf (stderr, "at %d %s\n", number, name); int r; size_t l = strlen (name);
    if (l > 5 && (!strcmp (name + l - 5, ".vert") || !strcmp (name + l - 5, ".frag"))) {
      int ok; GLuint one = shader (name[l - 1] == 't' ? GL_VERTEX_SHADER : GL_FRAGMENT_SHADER, text, strstr (text, "glsl_version: 1.20") ? "#version 120\n" : "#version 110\n", &ok); glDeleteShader (one);
      int must = strstr (text, "expect_result: pass") != NULL; r = must == ok; if (!r && !must) snprintf (why, sizeof why, "compiled, though it must not");
    } else r = runner (text);
    while (glGetError ()) ;
    for (char *q = why; *q; q++) if (*q == '\n' || *q == '\r') *q = ' ';
    printf ("TEST %s %s%s%.300s\n", name, r < 0 ? "skip" : r ? "pass" : "fail", r == 0 ? " " : "", r == 0 ? why : "");
  }
  printf ("done\n"); return 0;
}
