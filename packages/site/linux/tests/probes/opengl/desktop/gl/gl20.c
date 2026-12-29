/* The OpenGL 2.0 shader calls: each is made, and what it left is asked back or drawn. */
#include "probe.h"

static void current (const char *tag) {
  GLfloat f[4]; GLdouble d[4]; GLint i[4];
  glGetVertexAttribfv (1, GL_CURRENT_VERTEX_ATTRIB, f), floats (tag, f, 4);
}
static void attribs (void) {
  glVertexAttrib1d (1, 0.25); current ("1d");
  { const GLdouble v[] = { 0.25 }; glVertexAttrib1dv (1, v); current ("1dv"); }
  glVertexAttrib1f (1, 0.25f); current ("1f");
  { const GLfloat v[] = { 0.25f }; glVertexAttrib1fv (1, v); current ("1fv"); }
  glVertexAttrib1s (1, 3); current ("1s");
  { const GLshort v[] = { 3 }; glVertexAttrib1sv (1, v); current ("1sv"); }
  glVertexAttrib2d (1, 0.25, 0.5); current ("2d");
  { const GLdouble v[] = { 0.25, 0.5 }; glVertexAttrib2dv (1, v); current ("2dv"); }
  glVertexAttrib2f (1, 0.25f, 0.5f); current ("2f");
  { const GLfloat v[] = { 0.25f, 0.5f }; glVertexAttrib2fv (1, v); current ("2fv"); }
  glVertexAttrib2s (1, 3, -4); current ("2s");
  { const GLshort v[] = { 3, -4 }; glVertexAttrib2sv (1, v); current ("2sv"); }
  glVertexAttrib3d (1, 0.25, 0.5, 0.75); current ("3d");
  { const GLdouble v[] = { 0.25, 0.5, 0.75 }; glVertexAttrib3dv (1, v); current ("3dv"); }
  glVertexAttrib3f (1, 0.25f, 0.5f, 0.75f); current ("3f");
  { const GLfloat v[] = { 0.25f, 0.5f, 0.75f }; glVertexAttrib3fv (1, v); current ("3fv"); }
  glVertexAttrib3s (1, 3, -4, 5); current ("3s");
  { const GLshort v[] = { 3, -4, 5 }; glVertexAttrib3sv (1, v); current ("3sv"); }
  glVertexAttrib4d (1, 0.25, 0.5, 0.75, 0.125); current ("4d");
  { const GLdouble v[] = { 0.25, 0.5, 0.75, 0.125 }; glVertexAttrib4dv (1, v); current ("4dv"); }
  glVertexAttrib4f (1, 0.25f, 0.5f, 0.75f, 0.125f); current ("4f");
  { const GLfloat v[] = { 0.25f, 0.5f, 0.75f, 0.125f }; glVertexAttrib4fv (1, v); current ("4fv"); }
  glVertexAttrib4s (1, 3, -4, 5, 6); current ("4s");
  { const GLshort v[] = { 3, -4, 5, 6 }; glVertexAttrib4sv (1, v); current ("4sv"); }
  { const GLbyte v[] = { 127, -128, 64, 0 }; glVertexAttrib4bv (1, v); current ("4bv"); }
  { const GLbyte v[] = { 127, -128, 64, 0 }; glVertexAttrib4Nbv (1, v); current ("4Nbv"); }
  { const GLint v[] = { 2147483647, -2147483647, 1073741824, 0 }; glVertexAttrib4iv (1, v); current ("4iv"); }
  { const GLint v[] = { 2147483647, -2147483647, 1073741824, 0 }; glVertexAttrib4Niv (1, v); current ("4Niv"); }
  { const GLubyte v[] = { 255, 0, 51, 102 }; glVertexAttrib4ubv (1, v); current ("4ubv"); }
  { const GLubyte v[] = { 255, 0, 51, 102 }; glVertexAttrib4Nubv (1, v); current ("4Nubv"); }
  { const GLushort v[] = { 65535, 0, 13107, 26214 }; glVertexAttrib4usv (1, v); current ("4usv"); }
  { const GLushort v[] = { 65535, 0, 13107, 26214 }; glVertexAttrib4Nusv (1, v); current ("4Nusv"); }
  { const GLuint v[] = { 4294967295u, 0, 858993459u, 1717986918u }; glVertexAttrib4uiv (1, v); current ("4uiv"); }
  { const GLuint v[] = { 4294967295u, 0, 858993459u, 1717986918u }; glVertexAttrib4Nuiv (1, v); current ("4Nuiv"); }
  glVertexAttrib4Nub (1, 255, 0, 51, 102); current ("4Nub");
  GLdouble d[4]; GLint i[4];
  glVertexAttrib4f (1, 1, 2, 3, 4);
  glGetVertexAttribdv (1, GL_CURRENT_VERTEX_ATTRIB, d); VAL ("dv %.1f %.1f %.1f %.1f", d[0], d[1], d[2], d[3]);
  glGetVertexAttribiv (1, GL_CURRENT_VERTEX_ATTRIB, i); ints ("iv", i, 4);
  errors ("attribs");
}
static const char *vs =
  "#version 120\n"
  "attribute vec2 pos; attribute float extra; uniform float f1; uniform vec2 f2; uniform vec3 f3; uniform vec4 f4;\n"
  "uniform int i1; uniform ivec2 i2; uniform ivec3 i3; uniform ivec4 i4; uniform mat2 m2; uniform mat3 m3; uniform mat4 m4;\n"
  "varying vec4 c;\n"
  "void main() { float s = f1 + f2.y + f3.z + f4.w + float(i1 + i2.y + i3.z + i4.w) + m2[1][0] + m3[2][0] + m4[3][0];\n"
  "  c = vec4(fract(s / 100.0), extra, 0.5, 1.0); gl_Position = vec4(pos, 0.0, 1.0); }\n";
static const char *fs = "#version 120\nvarying vec4 c; void main() { gl_FragColor = c; }\n";

static GLuint shader (GLenum type, const char *text) {
  GLuint s = glCreateShader (type);
  GLint ok = 0, length = 0, got = -1;
  char source[2000];
  glShaderSource (s, 1, &text, NULL), glCompileShader (s);
  glGetShaderiv (s, GL_COMPILE_STATUS, &ok), glGetShaderiv (s, GL_SHADER_SOURCE_LENGTH, &length);
  glGetShaderSource (s, sizeof source, &got, source);
  VAL ("shader %d compiled %d source %d same %d is %d", type == GL_VERTEX_SHADER, ok, length == got + 1, !strcmp (source, text), glIsShader (s));
  return s;
}

static void drawn (const char *tag) {
  const float quad_at[] = { -1, -1, 1, -1, 1, 1, -1, 1 };
  unsigned char p[4];
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, quad_at), glEnableVertexAttribArray (0);
  glDrawArrays (GL_TRIANGLE_FAN, 0, 4), glDisableVertexAttribArray (0);
  glReadPixels (16, 16, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
  VAL ("%s %d %d %d", tag, p[0], p[1], p[2]);
}

static void program (void) {
  GLuint v = shader (GL_VERTEX_SHADER, vs), f = shader (GL_FRAGMENT_SHADER, fs), p = glCreateProgram ();
  GLint ok = 0, n = 0, count = 0, size, len;
  GLenum type;
  GLuint got[4];
  char name[64], log[400] = "";
  glAttachShader (p, v), glAttachShader (p, f);
  glBindAttribLocation (p, 0, "pos"), glBindAttribLocation (p, 3, "extra");
  glLinkProgram (p), glValidateProgram (p);
  glGetProgramiv (p, GL_LINK_STATUS, &ok), glGetProgramiv (p, GL_VALIDATE_STATUS, &n);
  glGetProgramInfoLog (p, sizeof log, &len, log);
  VAL ("linked %d valid %d is %d", ok, n, glIsProgram (p));
  glGetAttachedShaders (p, 4, &count, got);
  VAL ("attached %d", count);
  VAL ("pos %d extra %d none %d", glGetAttribLocation (p, "pos"), glGetAttribLocation (p, "extra"), glGetAttribLocation (p, "nothing"));
  glGetProgramiv (p, GL_ACTIVE_ATTRIBUTES, &n);
  VAL ("attributes %d", n);
  int attribs_seen = 0;
  for (int i = 0; i < n; i++) glGetActiveAttrib (p, i, sizeof name, &len, &size, &type, name), attribs_seen += (!strcmp (name, "pos") && type == GL_FLOAT_VEC2) + 2 * (!strcmp (name, "extra") && type == GL_FLOAT);
  VAL ("attribute names %d", attribs_seen);
  glGetProgramiv (p, GL_ACTIVE_UNIFORMS, &n);
  VAL ("uniforms %d", n);
  int types = 0;
  for (int i = 0; i < n; i++) glGetActiveUniform (p, i, sizeof name, &len, &size, &type, name), types += type + size;
  VAL ("uniform types %d", types);
  glUseProgram (p);
#define L(x) glGetUniformLocation (p, x)
  GLfloat out[16];
  GLint outi[4];
#define SEE(x, k) (memset (out, 0, sizeof out), glGetUniformfv (p, L (x), out), floats (x, out, k))
#define SEEI(x, k) (memset (outi, 0, sizeof outi), glGetUniformiv (p, L (x), outi), ints (x, outi, k))
  glUniform1f (L ("f1"), 1), glUniform2f (L ("f2"), 2, 3), glUniform3f (L ("f3"), 4, 5, 6), glUniform4f (L ("f4"), 7, 8, 9, 10);
  glUniform1i (L ("i1"), 1), glUniform2i (L ("i2"), 2, 3), glUniform3i (L ("i3"), 4, 5, 6), glUniform4i (L ("i4"), 7, 8, 9, 10);
  SEE ("f1", 1), SEE ("f2", 2), SEE ("f3", 3), SEE ("f4", 4), SEEI ("i1", 1), SEEI ("i2", 2), SEEI ("i3", 3), SEEI ("i4", 4);
  glVertexAttrib1f (3, 0.25f), drawn ("scalars");
  const GLfloat fv[4] = { 2, 4, 6, 8 };
  const GLint iv[4] = { 1, 3, 5, 7 };
  glUniform1fv (L ("f1"), 1, fv), glUniform2fv (L ("f2"), 1, fv), glUniform3fv (L ("f3"), 1, fv), glUniform4fv (L ("f4"), 1, fv);
  glUniform1iv (L ("i1"), 1, iv), glUniform2iv (L ("i2"), 1, iv), glUniform3iv (L ("i3"), 1, iv), glUniform4iv (L ("i4"), 1, iv);
  SEE ("f4", 4), SEEI ("i4", 4), drawn ("vectors");
  GLfloat m[16];
  for (int i = 0; i < 16; i++) m[i] = (float) i;
  glUniformMatrix2fv (L ("m2"), 1, GL_FALSE, m), glUniformMatrix3fv (L ("m3"), 1, GL_FALSE, m), glUniformMatrix4fv (L ("m4"), 1, GL_FALSE, m);
  SEE ("m2", 4), SEE ("m3", 9), SEE ("m4", 16), drawn ("matrices");
  glUniformMatrix4fv (L ("m4"), 1, GL_TRUE, m), SEE ("m4", 16), drawn ("transposed");
  errors ("uniforms");
  void *ptr = NULL;
  float data[8] = { 0 };
  GLint a[1];
  glVertexAttribPointer (3, 2, GL_FLOAT, GL_TRUE, 16, data), glEnableVertexAttribArray (3);
  glGetVertexAttribPointerv (3, GL_VERTEX_ATTRIB_ARRAY_POINTER, &ptr);
  VAL ("pointer %d", ptr == (void *) data);
  glGetVertexAttribiv (3, GL_VERTEX_ATTRIB_ARRAY_ENABLED, a), ints ("enabled", a, 1);
  glGetVertexAttribiv (3, GL_VERTEX_ATTRIB_ARRAY_SIZE, a), ints ("size", a, 1);
  glGetVertexAttribiv (3, GL_VERTEX_ATTRIB_ARRAY_STRIDE, a), ints ("stride", a, 1);
  glGetVertexAttribiv (3, GL_VERTEX_ATTRIB_ARRAY_NORMALIZED, a), ints ("normalized", a, 1);
  glDisableVertexAttribArray (3);
  glGetVertexAttribiv (3, GL_VERTEX_ATTRIB_ARRAY_ENABLED, a), ints ("disabled", a, 1);
  /* deleted while in use: it stays until it is no longer current */
  glDetachShader (p, v), glDeleteShader (v), glDeleteShader (f), glDeleteProgram (p);
  glGetProgramiv (p, GL_DELETE_STATUS, &n);
  VAL ("delete status %d is %d", n, glIsProgram (p));
  drawn ("still drawn");
  glUseProgram (0);
  VAL ("gone %d %d", glIsProgram (p), glIsShader (v));
  errors ("program");
}

static void draw_buffers (void) {
  const GLenum back = GL_BACK, none = GL_NONE;
  glDrawBuffers (1, &none), glClearColor (1, 1, 1, 1), glClear (GL_COLOR_BUFFER_BIT), picture ("none");
  glDrawBuffers (1, &back), glClearColor (0, 1, 0, 1), glClear (GL_COLOR_BUFFER_BIT), picture ("back");
  errors ("drawbuffers");
}

int main (int argc, char **argv) {
  static const struct probe_case list[] = { { "attribs", attribs }, { "program", program }, { "draw_buffers", draw_buffers } };
  return probe_main (argc, argv, list, 3, NULL);
}
