#include "probe.h"
#include "reset.h"

static void box (float x, float r, float g) {
  glColor3f (r, g, 0.5f), glRectf (x, -0.5f, x + 0.3f, 0.5f);
}

static void compile (void) {
  GLuint base = glGenLists (3);
  VAL ("gen %d is0 %d", base != 0, glIsList (base));
  glNewList (base, GL_COMPILE), box (-0.9f, 1, 0), glEndList ();
  glNewList (base + 1, GL_COMPILE), box (-0.4f, 0, 1), glTranslatef (0.1f, 0, 0), glEndList ();
  glNewList (base + 2, GL_COMPILE_AND_EXECUTE), box (0.2f, 1, 1), glEndList ();
  picture ("compile_and_execute");
  VAL ("islist %d %d %d", glIsList (base), glIsList (base + 2), glIsList (base + 3));
  begin_frame (), glLoadIdentity (), glCallList (base), glCallList (base + 1), glCallList (base + 2), picture ("call");
  GLfloat m[16]; glGetFloatv (GL_MODELVIEW_MATRIX, m), floats ("matrix_after", m, 16);
  begin_frame (), glLoadIdentity ();
  const GLubyte ub[] = { 0, 2 };
  glListBase (base), glCallLists (2, GL_UNSIGNED_BYTE, ub), picture ("calllists_ub");
  const GLushort us[] = { 1 }; const GLint in[] = { 0 }; const GLfloat fl[] = { 2 }; const GLshort sh[] = { 1 }; const GLbyte by[] = { 0 }; const GLuint ui[] = { 2 };
  const GLubyte two[] = { 0, 1 }, three[] = { 0, 0, 2 }, four[] = { 0, 0, 0, 1 };
  begin_frame (), glLoadIdentity (), glCallLists (1, GL_UNSIGNED_SHORT, us), glCallLists (1, GL_INT, in), glCallLists (1, GL_FLOAT, fl), picture ("calllists_types");
  begin_frame (), glLoadIdentity (), glCallLists (1, GL_SHORT, sh), glCallLists (1, GL_BYTE, by), glCallLists (1, GL_UNSIGNED_INT, ui), picture ("calllists_types2");
  begin_frame (), glLoadIdentity (), glCallLists (1, GL_2_BYTES, two), glCallLists (1, GL_3_BYTES, three), glCallLists (1, GL_4_BYTES, four), picture ("calllists_bytes");
  GLint b; glGetIntegerv (GL_LIST_BASE, &b); VAL ("base %d", b == (GLint) base);
  glDeleteLists (base, 3), VAL ("deleted %d", glIsList (base));
}

static void nested (void) {
  GLuint a = glGenLists (1), b = glGenLists (1);
  glNewList (b, GL_COMPILE), glCallList (a), glTranslatef (0.5f, 0, 0), glCallList (a), glEndList ();
  glNewList (a, GL_COMPILE), box (-0.8f, 1, 0), glEndList ();
  glCallList (b), picture ("nested");
  GLint i; glNewList (a, GL_COMPILE); glGetIntegerv (GL_LIST_INDEX, &i); VAL ("index %d", i == (GLint) a);
  glGetIntegerv (GL_LIST_MODE, &i); VAL ("mode %x", i);
  glNewList (b, GL_COMPILE); errors ("nested_new");
  glEndList (); glEndList (); errors ("end_outside");
}

/* A list holds the call of another by name: made later, made again, or calling itself. */
static void by_name (void) {
  GLuint a = glGenLists (1), b = glGenLists (1);
  glNewList (a, GL_COMPILE), box (-0.8f, 1, 0), glEndList ();
  glNewList (b, GL_COMPILE), glCallList (a), glEndList ();
  glNewList (a, GL_COMPILE), box (0, 0, 1), glEndList ();
  glCallList (b), picture ("remade");
  glDeleteLists (a, 1), begin_frame (), glCallList (b), picture ("child_deleted");
  GLuint self = glGenLists (1);
  glNewList (self, GL_COMPILE), box (-0.5f, 1, 1), glCallList (self), glEndList ();
  begin_frame (), glCallList (self), picture ("itself"), errors ("itself");
}

static void rectangle_uniform (void) {
  static const char *src = "#version 120\nuniform mat2x3 m; void main () { gl_FragColor = vec4 (m[0] * 0.5 + m[1] * 0.5, 1.0); }";
  GLuint f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram (), l = glGenLists (1);
  glShaderSource (f, 1, &src, NULL), glCompileShader (f), glAttachShader (p, f), glLinkProgram (p), glUseProgram (p);
  GLint at = glGetUniformLocation (p, "m");
  GLfloat red[6] = { 1, 0, 0, 1, 0, 0 }, blue[6] = { 0, 0, 1, 0, 0, 1 };
  glUniformMatrix2x3fv (at, 1, GL_FALSE, blue);
  glNewList (l, GL_COMPILE), glUniformMatrix2x3fv (at, 1, GL_FALSE, red), glEndList ();
  quad (-1, -1, 1, 1), picture ("before_call");
  memset (red, 0, sizeof red);
  glCallList (l), begin_frame (), quad (-1, -1, 1, 1), picture ("after_call");
  glUseProgram (0), glDeleteProgram (p), glDeleteShader (f);
}

/* State set in a list, and the vertex data captured when it was made. */
static void captured (void) {
  float v[] = { -0.8f, -0.8f, 0.8f, -0.8f, 0, 0.8f };
  GLubyte c[] = { 255, 0, 0, 0, 255, 0, 0, 0, 255 };
  GLuint l = glGenLists (1);
  glVertexPointer (2, GL_FLOAT, 0, v), glColorPointer (3, GL_UNSIGNED_BYTE, 0, c);
  glEnableClientState (GL_VERTEX_ARRAY), glEnableClientState (GL_COLOR_ARRAY);
  glNewList (l, GL_COMPILE), glDrawArrays (GL_TRIANGLES, 0, 3), glEndList ();
  memset (v, 0, sizeof v), memset (c, 0, sizeof c);
  glCallList (l), picture ("drawarrays_in_list");
  begin_frame ();
  GLuint t = checker (); glEnable (GL_TEXTURE_2D);
  GLuint s = glGenLists (1);
  glNewList (s, GL_COMPILE), glEnable (GL_TEXTURE_2D), glBindTexture (GL_TEXTURE_2D, t), glColor3f (1, 1, 1), quad (-1, -1, 0, 0), glDisable (GL_TEXTURE_2D), glEndList ();
  glDisableClientState (GL_VERTEX_ARRAY), glDisableClientState (GL_COLOR_ARRAY), glDisable (GL_TEXTURE_2D);
  glCallList (s), glColor3f (1, 0, 0), quad (0, 0, 1, 1), picture ("state_in_list");
}

/* A list with more vertices than one buffer of 65535 takes. */
static void large (void) {
  GLuint l = glGenLists (1);
  glNewList (l, GL_COMPILE);
  glBegin (GL_TRIANGLES);
  for (int i = 0; i < 40000; i++) {
    float y = -1 + 2.0f * (float) i / 40000;
    glColor3f ((float) (i & 255) / 255, 0.5f, 1), glVertex2f (-1, y), glVertex2f (1, y), glVertex2f (0, y + 0.01f);
  }
  glEnd ();
  glEndList ();
  glCallList (l), picture ("large_list");
  begin_frame ();
  glBegin (GL_TRIANGLES);
  for (int i = 0; i < 40000; i++) {
    float y = -1 + 2.0f * (float) i / 40000;
    glColor3f (0.5f, (float) (i & 255) / 255, 1), glVertex2f (-1, y), glVertex2f (1, y), glVertex2f (0, y + 0.01f);
  }
  glEnd ();
  picture ("large_immediate");
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "compile", compile }, { "nested", nested }, { "byname", by_name }, { "rectuniform", rectangle_uniform }, { "captured", captured }, { "large", large } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
