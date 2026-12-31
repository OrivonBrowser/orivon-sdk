/* Shaders and programs. Locations are asked once for each link. */
#include <stdlib.h>
#include <string.h>
#include "internal.h"

GL_APICALL void GL_APIENTRY glShaderSource (GLuint shader, GLsizei count, const GLchar *const *string, const GLint *length) {
  if (!orivon_gl_ctx) return;
  if (count < 0 || !string) { orivon_gl_error (GL_INVALID_VALUE); return; }
  for (GLsizei i = 0; i < count; i++) if (!string[i]) { orivon_gl_error (GL_INVALID_OPERATION); return; }
  size_t total = 0;
  for (GLsizei i = 0; i < count; i++) total += length && length[i] >= 0 ? (size_t) length[i] : strlen (string[i]);
  char *source = malloc (total + 1);
  if (!source) { orivon_gl_error (GL_OUT_OF_MEMORY); return; }
  size_t at = 0;
  for (GLsizei i = 0; i < count; i++) {
    size_t n = length && length[i] >= 0 ? (size_t) length[i] : strlen (string[i]);
    memcpy (source + at, string[i], n), at += n;
  }
  uint32_t words[1] = { shader };
  orivon_gl_send (OP_glShaderSource, words, 1, source, total);
  free (source);
}
GL_APICALL void GL_APIENTRY glShaderBinary (GLsizei count, const GLuint *shaders, GLenum format, const void *binary, GLsizei length) {
  (void) count, (void) shaders, (void) format, (void) binary, (void) length;
  orivon_gl_error (GL_INVALID_ENUM);
}
GL_APICALL void GL_APIENTRY glReleaseShaderCompiler (void) {}
GL_APICALL void GL_APIENTRY glGetProgramBinary (GLuint program, GLsizei size, GLsizei *length, GLenum *format, void *binary) {
  (void) program, (void) size, (void) format, (void) binary;
  if (length) *length = 0;
  orivon_gl_error (GL_INVALID_OPERATION);
}
GL_APICALL void GL_APIENTRY glProgramBinary (GLuint program, GLenum format, const void *binary, GLsizei length) {
  (void) program, (void) format, (void) binary, (void) length;
  orivon_gl_error (GL_INVALID_ENUM);
}
GL_APICALL void GL_APIENTRY glBindAttribLocation (GLuint program, GLuint index, const GLchar *name) {
  uint32_t words[2] = { program, index };
  orivon_gl_send (OP_glBindAttribLocation, words, 2, name, strlen (name));
}

static void copy_text (const char *from, GLsizei size, GLsizei *length, GLchar *to) {
  GLsizei n = 0;
  if (size > 0 && to) {
    n = (GLsizei) strlen (from);
    if (n > size - 1) n = size - 1;
    memcpy (to, from, (size_t) n), to[n] = 0;
  }
  if (length) *length = n;
}
static void log_of (uint32_t kind, GLuint object, GLsizei size, GLsizei *length, GLchar *out) {
  if (size < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  char *text = calloc (1, ORIVON_RING_REPLY_BYTES - 8);
  if (!text) return;
  double v;
  if (orivon_gl_get (kind, object, GL_SHADER_SOURCE_LENGTH, 0, NULL, 0, &v, 1, text, ORIVON_RING_REPLY_BYTES - 16) >= 0) copy_text (text, size, length, out);
  free (text);
}
GL_APICALL void GL_APIENTRY glGetShaderInfoLog (GLuint shader, GLsizei size, GLsizei *length, GLchar *log) { log_of (GET_SHADER_LOG, shader, size, length, log); }
GL_APICALL void GL_APIENTRY glGetProgramInfoLog (GLuint program, GLsizei size, GLsizei *length, GLchar *log) { log_of (GET_PROGRAM_LOG, program, size, length, log); }
GL_APICALL void GL_APIENTRY glGetShaderSource (GLuint shader, GLsizei size, GLsizei *length, GLchar *source) { log_of (GET_SHADER, shader, size, length, source); }

static void params_of (uint32_t kind, GLuint object, GLenum pname, GLint *params) {
  double v;
  if (orivon_gl_get (kind, object, pname, 0, NULL, 0, &v, 1, NULL, 0) == 1) *params = (GLint) v;
}
GL_APICALL void GL_APIENTRY glGetShaderiv (GLuint shader, GLenum pname, GLint *params) { params_of (GET_SHADER, shader, pname, params); }
GL_APICALL void GL_APIENTRY glGetProgramiv (GLuint program, GLenum pname, GLint *params) {
  double v;
  if (orivon_gl_get (GET_PROGRAM, program, pname, 0, NULL, 0, &v, 1, NULL, 0) != 1) return;
  *params = (GLint) v;
  if (pname == GL_LINK_STATUS && v != 0) orivon_gl_know (IS_PROGRAM, program, 1);
}
GL_APICALL void GL_APIENTRY glGetAttachedShaders (GLuint program, GLsizei max, GLsizei *count, GLuint *shaders) {
  double v[8];
  if (max < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  int n = orivon_gl_get (GET_ATTACHED_SHADERS, program, 0, 0, NULL, 0, v, 8, NULL, 0), i = 0;
  for (; i < n && i < max; i++) shaders[i] = (GLuint) v[i];
  if (count) *count = i;
}

static GLint named (uint32_t kind, GLuint program, const GLchar *name) {
  double v = -1;
  if (!name || orivon_gl_get (kind, program, 0, 0, name, strlen (name), &v, 1, NULL, 0) != 1) return -1;
  return (GLint) v;
}
GL_APICALL GLint GL_APIENTRY glGetFragDataLocation (GLuint program, const GLchar *name) { return named (GET_FRAG_LOCATION, program, name); }

/* A location is asked once for each link, one that there is none of too: a program asks for those at every frame. */
static GLint location_of (uint32_t kind, GLuint program, const GLchar *name) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c || !name) return -1;
  unsigned h = program + kind;
  for (const char *s = name; *s; s++) h = h * 31 + (unsigned char) *s;
  struct orivon_location **bucket = &c->share->locations[h % 64];
  orivon_gl_shared_lock ();
  struct orivon_location *found = *bucket;
  while (found && !(found->kind == kind && found->program == program && !strcmp (found->name, name))) found = found->next;
  GLint known = found ? found->location : 0;
  uint32_t links = c->share->links;
  orivon_gl_shared_unlock ();
  if (found) return known;
  double v[2] = { -1, 0 };
  if (orivon_gl_get (kind, program, 0, 0, name, strlen (name), v, 2, NULL, 0) != 2) return -1;
  GLint location = (GLint) v[0];
  if (v[1] == 0) return location; /* not linked: the question is an error each time */
  orivon_gl_know (IS_PROGRAM, program, 1);
  struct orivon_location *l = malloc (sizeof *l + strlen (name) + 1);
  if (l) {
    l->kind = kind, l->program = program, l->location = location, strcpy (l->name, name);
    orivon_gl_shared_lock ();
    /* Another thread may have linked it anew since it was asked. */
    if (links == c->share->links) l->next = *bucket, *bucket = l;
    else free (l);
    orivon_gl_shared_unlock ();
  }
  return location;
}
GL_APICALL GLint GL_APIENTRY glGetAttribLocation (GLuint program, const GLchar *name) { return location_of (GET_ATTRIB_LOCATION, program, name); }
GL_APICALL GLint GL_APIENTRY glGetUniformLocation (GLuint program, const GLchar *name) { return location_of (GET_UNIFORM_LOCATION, program, name); }
GL_APICALL GLuint GL_APIENTRY glGetUniformBlockIndex (GLuint program, const GLchar *name) { return (GLuint) named (GET_BLOCK_INDEX, program, name); }

static void active (uint32_t kind, GLuint program, GLuint index, GLsizei size, GLsizei *length, GLint *count, GLenum *type, GLchar *name) {
  double v[2];
  char text[1024];
  if (size < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  if (orivon_gl_get (kind, program, index, 0, NULL, 0, v, 2, text, sizeof text) != 2) return;
  *count = (GLint) v[0], *type = (GLenum) v[1];
  copy_text (text, size, length, name);
}
GL_APICALL void GL_APIENTRY glGetActiveUniform (GLuint program, GLuint index, GLsizei bufSize, GLsizei *length, GLint *size, GLenum *type, GLchar *name) {
  active (GET_ACTIVE_UNIFORM, program, index, bufSize, length, size, type, name);
}
GL_APICALL void GL_APIENTRY glGetActiveAttrib (GLuint program, GLuint index, GLsizei bufSize, GLsizei *length, GLint *size, GLenum *type, GLchar *name) {
  active (GET_ACTIVE_ATTRIB, program, index, bufSize, length, size, type, name);
}
GL_APICALL void GL_APIENTRY glGetTransformFeedbackVarying (GLuint program, GLuint index, GLsizei bufSize, GLsizei *length, GLsizei *size, GLenum *type, GLchar *name) {
  active (GET_TF_VARYING, program, index, bufSize, length, size, type, name);
}

static void uniform_values (GLuint program, GLint location, double *v, int *n) { *n = orivon_gl_get (GET_UNIFORM, program, (uint32_t) location, 0, NULL, 0, v, 16, NULL, 0); }
#define GET_UNIFORM_V(name, T) GL_APICALL void GL_APIENTRY name (GLuint program, GLint location, T *params) { \
    double v[16]; int n; uniform_values (program, location, v, &n); for (int i = 0; i < n; i++) params[i] = (T) v[i]; }
GET_UNIFORM_V (glGetUniformfv, GLfloat)
GET_UNIFORM_V (glGetUniformiv, GLint)
GET_UNIFORM_V (glGetUniformuiv, GLuint)

/* Names or indices asked about in one record; the numbers one answer has at most (connection.ts). */
#define AT_ONCE 64
#define ANSWERED 1024

/* Several names as one text, a line each. */
static char *lines (GLsizei count, const GLchar *const *names, size_t *bytes) {
  size_t total = 0;
  for (GLsizei i = 0; i < count; i++) total += strlen (names[i]) + 1;
  char *text = malloc (total + 1), *at = text;
  if (!text) return NULL;
  for (GLsizei i = 0; i < count; i++) {
    size_t n = strlen (names[i]);
    memcpy (at, names[i], n), at += n;
    if (i + 1 < count) *at++ = '\n';
  }
  *bytes = (size_t) (at - text);
  return text;
}
GL_APICALL void GL_APIENTRY glTransformFeedbackVaryings (GLuint program, GLsizei count, const GLchar *const *varyings, GLenum mode) {
  size_t bytes = 0;
  /* Before a name is read: the array need not hold a count that is too large. */
  if (mode != GL_INTERLEAVED_ATTRIBS && mode != GL_SEPARATE_ATTRIBS) { orivon_gl_error (GL_INVALID_ENUM); return; }
  if (count < 0 || (mode == GL_SEPARATE_ATTRIBS && count > orivon_gl_limit (GL_MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS))) { orivon_gl_error (GL_INVALID_VALUE); return; }
  char *text = lines (count, varyings, &bytes);
  if (!text) return;
  uint32_t words[2] = { program, mode };
  orivon_gl_send (OP_glTransformFeedbackVaryings, words, 2, text, bytes);
  free (text);
}
GL_APICALL void GL_APIENTRY glGetUniformIndices (GLuint program, GLsizei count, const GLchar *const *names, GLuint *indices) {
  double v[AT_ONCE];
  if (count < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  for (GLsizei at = 0; at < count; at += AT_ONCE) {
    size_t bytes = 0;
    GLsizei some = count - at < AT_ONCE ? count - at : AT_ONCE;
    char *text = lines (some, names + at, &bytes);
    if (!text) return;
    int n = orivon_gl_get (GET_UNIFORM_INDICES, program, 0, 0, text, bytes, v, AT_ONCE, NULL, 0);
    free (text);
    if (n <= 0) return;
    for (int i = 0; i < n && i < some; i++) indices[at + i] = (GLuint) v[i];
  }
}
GL_APICALL void GL_APIENTRY glGetActiveUniformsiv (GLuint program, GLsizei count, const GLuint *indices, GLenum pname, GLint *params) {
  double v[AT_ONCE];
  if (count < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  for (GLsizei at = 0; at < count; at += AT_ONCE) {
    GLsizei some = count - at < AT_ONCE ? count - at : AT_ONCE;
    int n = orivon_gl_get (GET_ACTIVE_UNIFORMS, program, pname, 0, indices + at, (size_t) some * 4, v, AT_ONCE, NULL, 0);
    if (n <= 0) return;
    for (int i = 0; i < n && i < some; i++) params[at + i] = (GLint) v[i];
  }
}
GL_APICALL void GL_APIENTRY glGetActiveUniformBlockiv (GLuint program, GLuint block, GLenum pname, GLint *params) {
  double v[ANSWERED];
  int n = orivon_gl_get (GET_BLOCK_PARAM, program, block, pname, NULL, 0, v, ANSWERED, NULL, 0);
  for (int i = 0; i < n && i < ANSWERED; i++) params[i] = (GLint) v[i];
}
GL_APICALL void GL_APIENTRY glGetActiveUniformBlockName (GLuint program, GLuint block, GLsizei bufSize, GLsizei *length, GLchar *name) {
  char text[1024];
  double v;
  if (orivon_gl_get (GET_BLOCK_NAME, program, block, 0, NULL, 0, &v, 1, text, sizeof text) >= 0) copy_text (text, bufSize, length, name);
}
