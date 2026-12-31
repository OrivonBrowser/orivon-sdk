/* Calls that carry data: buffers, uniforms, lists, and reading a buffer back. */
#include <stdlib.h>
#include <string.h>
#include "internal.h"

/* The buffer bound to a target, and with it the shared lock, which the caller gives back. Neither where there is none. */
static struct orivon_buffer *bound (GLenum target) {
  GLuint *slot = orivon_gl_binding (target);
  if (!orivon_gl_ctx) return NULL;
  if (!slot) { orivon_gl_error (GL_INVALID_ENUM); return NULL; }
  if (!*slot) { orivon_gl_error (GL_INVALID_OPERATION); return NULL; }
  orivon_gl_shared_lock ();
  struct orivon_buffer *b = orivon_gl_buffer (*slot, 1);
  if (!b) orivon_gl_shared_unlock ();
  return b;
}

static void fill (struct orivon_buffer *b, GLenum target, GLsizeiptr size, const void *data, GLenum usage) {
  if (size < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  if (data && (size_t) size > orivon_gl_reach (data)) { orivon_gl_error (GL_OUT_OF_MEMORY); return; }
  int doubt = orivon_gl_ctx->doubt, same = size && b->size == size && b->usage == usage;
  b->size = size, b->usage = usage;
  orivon_gl_unmap (b);
  if (target == GL_ELEMENT_ARRAY_BUFFER || b->shadow) {
    free (b->shadow);
    b->shadow = calloc (1, size ? (size_t) size : 1);
    if (b->shadow && data) memcpy (b->shadow, data, (size_t) size);
  }
  uint32_t words[2] = { target, usage };
  if (data) orivon_gl_send (OP_glBufferData, words, 2, data, (size_t) size);
  else { /* the size alone */
    uint32_t *w = orivon_gl_record (OP_glBufferData, 16);
    if (!w) return;
    w[0] = target, w[1] = usage, w[2] = ORIVON_NULL_DATA, w[3] = (uint32_t) size;
    orivon_gl_end ();
  }
  /* A running frame fills buffers of another size every time: it can fail only for lack of memory, told at the swap. */
  if (same || orivon_gl_ctx->presenting) orivon_gl_ctx->doubt = doubt;
}
GL_APICALL void GL_APIENTRY glBufferData (GLenum target, GLsizeiptr size, const void *data, GLenum usage) {
  struct orivon_buffer *b = bound (target);
  if (!b) return;
  fill (b, target, size, data, usage);
  orivon_gl_shared_unlock ();
}

static void fill_part (struct orivon_buffer *b, GLenum target, GLintptr offset, GLsizeiptr size, const void *data) {
  if (offset < 0 || size < 0 || size > b->size || offset > b->size - size) { orivon_gl_error (GL_INVALID_VALUE); return; }
  if (b->map) { orivon_gl_error (GL_INVALID_OPERATION); return; }
  if (!size || !data) return;
  if (b->shadow) memcpy (b->shadow + offset, data, (size_t) size);
  uint32_t words[2] = { target, (uint32_t) offset };
  orivon_gl_send (OP_glBufferSubData, words, 2, data, (size_t) size);
}
GL_APICALL void GL_APIENTRY glBufferSubData (GLenum target, GLintptr offset, GLsizeiptr size, const void *data) {
  struct orivon_buffer *b = bound (target);
  if (!b) return;
  fill_part (b, target, offset, size, data);
  orivon_gl_shared_unlock ();
}

static void *map (struct orivon_buffer *b, GLenum target, GLintptr offset, GLsizeiptr length, GLbitfield access) {
  if (offset < 0 || length < 0 || length > b->size || offset > b->size - length || (access & ~0x3fu)) { orivon_gl_error (GL_INVALID_VALUE); return NULL; }
  GLbitfield unread = GL_MAP_INVALIDATE_RANGE_BIT | GL_MAP_INVALIDATE_BUFFER_BIT | GL_MAP_UNSYNCHRONIZED_BIT;
  if (b->map || !length || !(access & (GL_MAP_READ_BIT | GL_MAP_WRITE_BIT)) || ((access & GL_MAP_READ_BIT) && (access & unread))
      || ((access & GL_MAP_FLUSH_EXPLICIT_BIT) && !(access & GL_MAP_WRITE_BIT))) { orivon_gl_error (GL_INVALID_OPERATION); return NULL; }
  if (!(b->map = calloc (1, (size_t) length))) { orivon_gl_error (GL_OUT_OF_MEMORY); return NULL; }
  b->map_offset = offset, b->map_length = length, b->map_access = access, b->mapper = orivon_gl_ctx;
  /* What is not invalidated is what the buffer holds: unmapping writes the whole range back. */
  if ((access & GL_MAP_READ_BIT) || !(access & (GL_MAP_INVALIDATE_RANGE_BIT | GL_MAP_INVALIDATE_BUFFER_BIT | GL_MAP_FLUSH_EXPLICIT_BIT))) {
    if (b->shadow) memcpy (b->map, b->shadow + offset, (size_t) length);
    else if (orivon_ring_direct (orivon_gl_ring)) {
      uint32_t *w = orivon_gl_record_sync (OP_glMapBufferRange, 16);
      if (w) {
        w[0] = target, w[1] = (uint32_t) offset, w[2] = (uint32_t) length, w[3] = (uint32_t) (uintptr_t) b->map;
        orivon_gl_wait ();
        orivon_gl_done ();
      }
    }
  }
  return b->map;
}
GL_APICALL void *GL_APIENTRY glMapBufferRange (GLenum target, GLintptr offset, GLsizeiptr length, GLbitfield access) {
  struct orivon_buffer *b = bound (target);
  if (!b) return NULL;
  void *r = map (b, target, offset, length, access);
  orivon_gl_shared_unlock ();
  return r;
}

#ifndef ORIVON_DESKTOP_GL
GL_APICALL GLboolean GL_APIENTRY glUnmapBuffer (GLenum target);
GL_APICALL void GL_APIENTRY glGetBufferPointerv (GLenum target, GLenum pname, void **params);
/* GL_OES_mapbuffer: the whole buffer, to be written, and what is not written stays. */
GL_APICALL void *GL_APIENTRY glMapBufferOES (GLenum target, GLenum access) {
  if (access != 0x88B9 /* GL_WRITE_ONLY_OES */) { orivon_gl_error (GL_INVALID_ENUM); return NULL; }
  struct orivon_buffer *b = bound (target);
  if (!b) return NULL;
  GLsizeiptr size = b->size;
  orivon_gl_shared_unlock ();
  return glMapBufferRange (target, 0, size, GL_MAP_WRITE_BIT);
}
GL_APICALL GLboolean GL_APIENTRY glUnmapBufferOES (GLenum target) { return glUnmapBuffer (target); }
GL_APICALL void GL_APIENTRY glGetBufferPointervOES (GLenum target, GLenum pname, void **params) { glGetBufferPointerv (target, pname, params); }
#endif

static void flush_range (GLenum target, struct orivon_buffer *b, GLintptr offset, GLsizeiptr length) {
  if (!length) return;
  if (b->shadow) memcpy (b->shadow + b->map_offset + offset, b->map + offset, (size_t) length);
  uint32_t words[2] = { target, (uint32_t) (b->map_offset + offset) };
  orivon_gl_send (OP_glBufferSubData, words, 2, b->map + offset, (size_t) length);
}

static void flush_mapped (struct orivon_buffer *b, GLenum target, GLintptr offset, GLsizeiptr length) {
  if (!b->map || !(b->map_access & GL_MAP_FLUSH_EXPLICIT_BIT)) { orivon_gl_error (GL_INVALID_OPERATION); return; }
  if (offset < 0 || length < 0 || length > b->map_length || offset > b->map_length - length) { orivon_gl_error (GL_INVALID_VALUE); return; }
  flush_range (target, b, offset, length);
}
GL_APICALL void GL_APIENTRY glFlushMappedBufferRange (GLenum target, GLintptr offset, GLsizeiptr length) {
  struct orivon_buffer *b = bound (target);
  if (!b) return;
  flush_mapped (b, target, offset, length);
  orivon_gl_shared_unlock ();
}

static GLboolean unmap (struct orivon_buffer *b, GLenum target) {
  if (!b->map) { orivon_gl_error (GL_INVALID_OPERATION); return GL_FALSE; }
  if ((b->map_access & GL_MAP_WRITE_BIT) && !(b->map_access & GL_MAP_FLUSH_EXPLICIT_BIT)) flush_range (target, b, 0, b->map_length);
  orivon_gl_unmap (b);
  return GL_TRUE;
}
GL_APICALL GLboolean GL_APIENTRY glUnmapBuffer (GLenum target) {
  struct orivon_buffer *b = bound (target);
  if (!b) return GL_FALSE;
  GLboolean r = unmap (b, target);
  orivon_gl_shared_unlock ();
  return r;
}

GL_APICALL void GL_APIENTRY glGetBufferPointerv (GLenum target, GLenum pname, void **params) {
  struct orivon_buffer *b = bound (target);
  if (!b) return;
  if (pname == GL_BUFFER_MAP_POINTER) *params = b->map;
  else orivon_gl_error (GL_INVALID_ENUM);
  orivon_gl_shared_unlock ();
}
static int buffer_value (const struct orivon_buffer *b, GLenum pname, GLint64 *v) {
  switch (pname) {
    case GL_BUFFER_SIZE: *v = b->size; return 1;
    case GL_BUFFER_USAGE: *v = b->usage; return 1;
    case GL_BUFFER_MAPPED: *v = b->map != NULL; return 1;
    case GL_BUFFER_ACCESS_FLAGS: *v = b->map ? b->map_access : 0; return 1;
    case GL_BUFFER_MAP_LENGTH: *v = b->map ? b->map_length : 0; return 1;
    case GL_BUFFER_MAP_OFFSET: *v = b->map ? b->map_offset : 0; return 1;
    case 0x88BB /* GL_BUFFER_ACCESS_OES */: *v = 0x88B9; return 1;
    default: orivon_gl_error (GL_INVALID_ENUM); return 0;
  }
}
static int buffer_param (GLenum target, GLenum pname, GLint64 *v) {
  struct orivon_buffer *b = bound (target);
  if (!b) return 0;
  int known = buffer_value (b, pname, v);
  orivon_gl_shared_unlock ();
  return known;
}
GL_APICALL void GL_APIENTRY glGetBufferParameteriv (GLenum target, GLenum pname, GLint *params) {
  GLint64 v;
  if (buffer_param (target, pname, &v)) *params = (GLint) v;
}
GL_APICALL void GL_APIENTRY glGetBufferParameteri64v (GLenum target, GLenum pname, GLint64 *params) {
  GLint64 v;
  if (buffer_param (target, pname, &v)) *params = v;
}

/* What a driver refuses is told here, where the mappings and sizes are known. The library's copy of an element buffer
 * follows what the card copies into it, or goes where it cannot. */
static int copied (struct orivon_buffer *r, struct orivon_buffer *w, GLintptr at, GLintptr into, GLsizeiptr size) {
  if (!r || !w || r->map || w->map) { orivon_gl_error (GL_INVALID_OPERATION); return 0; }
  if (at < 0 || into < 0 || size < 0 || size > r->size || at > r->size - size || size > w->size || into > w->size - size
      || (r == w && at < into + size && into < at + size)) { orivon_gl_error (GL_INVALID_VALUE); return 0; }
  if (w->shadow && r->shadow) memcpy (w->shadow + into, r->shadow + at, (size_t) size);
  else free (w->shadow), w->shadow = NULL;
  return size > 0;
}
GL_APICALL void GL_APIENTRY glCopyBufferSubData (GLenum from, GLenum to, GLintptr at, GLintptr into, GLsizeiptr size) {
  GLuint *read = orivon_gl_binding (from), *write = orivon_gl_binding (to);
  if (!orivon_gl_ctx) return;
  if (!read || !write) { orivon_gl_error (GL_INVALID_ENUM); return; }
  orivon_gl_shared_lock ();
  int good = copied (orivon_gl_buffer (*read, 1), orivon_gl_buffer (*write, 1), at, into, size);
  uint32_t *w = good ? orivon_gl_record (OP_glCopyBufferSubData, 20) : NULL;
  if (w) w[0] = from, w[1] = to, w[2] = (uint32_t) at, w[3] = (uint32_t) into, w[4] = (uint32_t) size, orivon_gl_end ();
  orivon_gl_shared_unlock ();
}

/* Uniform arrays: the location, whether the matrices are transposed, the values. */
static void uniforms (uint16_t op, GLint location, GLsizei count, GLboolean transpose, const void *v, int components) {
  if (!orivon_gl_ctx || location == -1) return;
  if (count < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  if (!count) return;
  /* A count past the uniform's array is no error, and past what any array has no more is read than the memory holds. */
  size_t each = (size_t) components * 4, most = v ? orivon_gl_reach (v) / each : 0, n = count < 16384 ? (size_t) count : 16384;
  uint32_t words[2] = { (uint32_t) location, transpose };
  orivon_gl_send (op, words, 2, v, (n < most ? n : most) * each);
}
#define UNIFORM_V(name, n, T) GL_APICALL void GL_APIENTRY name (GLint location, GLsizei count, const T *value) { uniforms (OP_##name, location, count, 0, value, n); }
UNIFORM_V (glUniform1fv, 1, GLfloat) UNIFORM_V (glUniform2fv, 2, GLfloat) UNIFORM_V (glUniform3fv, 3, GLfloat) UNIFORM_V (glUniform4fv, 4, GLfloat)
UNIFORM_V (glUniform1iv, 1, GLint) UNIFORM_V (glUniform2iv, 2, GLint) UNIFORM_V (glUniform3iv, 3, GLint) UNIFORM_V (glUniform4iv, 4, GLint)
UNIFORM_V (glUniform1uiv, 1, GLuint) UNIFORM_V (glUniform2uiv, 2, GLuint) UNIFORM_V (glUniform3uiv, 3, GLuint) UNIFORM_V (glUniform4uiv, 4, GLuint)
#define MATRIX_V(name, n) GL_APICALL void GL_APIENTRY name (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value) { uniforms (OP_##name, location, count, transpose, value, n); }
MATRIX_V (glUniformMatrix2fv, 4) MATRIX_V (glUniformMatrix3fv, 9) MATRIX_V (glUniformMatrix4fv, 16)
MATRIX_V (glUniformMatrix2x3fv, 6) MATRIX_V (glUniformMatrix3x2fv, 6) MATRIX_V (glUniformMatrix2x4fv, 8)
MATRIX_V (glUniformMatrix4x2fv, 8) MATRIX_V (glUniformMatrix3x4fv, 12) MATRIX_V (glUniformMatrix4x3fv, 12)

#define CLEAR_V(name, T) GL_APICALL void GL_APIENTRY name (GLenum buffer, GLint drawbuffer, const T *value) { \
    uint32_t words[2] = { buffer, (uint32_t) drawbuffer }; orivon_gl_send (OP_##name, words, 2, value, buffer == GL_COLOR ? 16 : 4); }
CLEAR_V (glClearBufferfv, GLfloat)
CLEAR_V (glClearBufferiv, GLint)
CLEAR_V (glClearBufferuiv, GLuint)

GL_APICALL void GL_APIENTRY glDrawBuffers (GLsizei n, const GLenum *bufs) {
  if (n < 0 || n > orivon_gl_limit (GL_MAX_DRAW_BUFFERS)) { orivon_gl_error (GL_INVALID_VALUE); return; }
  orivon_gl_send (OP_glDrawBuffers, NULL, 0, bufs, (size_t) n * 4);
}
GL_APICALL void GL_APIENTRY glInvalidateFramebuffer (GLenum target, GLsizei n, const GLenum *attachments) {
  if (n < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  uint32_t words[1] = { target };
  orivon_gl_send (OP_glInvalidateFramebuffer, words, 1, attachments, (size_t) n * 4);
}
GL_APICALL void GL_APIENTRY glInvalidateSubFramebuffer (GLenum target, GLsizei n, const GLenum *attachments, GLint x, GLint y, GLsizei width, GLsizei height) {
  if (n < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  uint32_t words[5] = { target, (uint32_t) x, (uint32_t) y, (uint32_t) width, (uint32_t) height };
  orivon_gl_send (OP_glInvalidateSubFramebuffer, words, 5, attachments, (size_t) n * 4);
}
