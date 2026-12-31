/* Vertex attributes and draws. Arrays in the program's memory are uploaded into buffers of the library's own just
 * before the draw that reads them, as far as that draw reads. */
#include <stdlib.h>
#include <string.h>
#include "internal.h"

int orivon_gl_type_size (GLenum type) {
  switch (type) {
    case GL_BYTE: case GL_UNSIGNED_BYTE: return 1;
    case GL_SHORT: case GL_UNSIGNED_SHORT: case GL_HALF_FLOAT: case 0x8D61 /* GL_HALF_FLOAT_OES */: return 2;
    default: return 4;
  }
}

static void attrib_pointer (uint16_t op, GLuint index, GLint size, GLenum type, GLboolean normalized, GLsizei stride, uintptr_t offset) {
  uint32_t *w = orivon_gl_record (op, 24);
  if (!w) return;
  w[0] = index, w[1] = (uint32_t) size, w[2] = type, w[3] = normalized, w[4] = (uint32_t) stride, w[5] = (uint32_t) offset;
  orivon_gl_end ();
}

static void set_attrib (GLuint index, GLint size, GLenum type, GLboolean normalized, GLboolean integer, GLsizei stride, const void *pointer) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return;
  if (index >= ORIVON_ATTRIBS || size < 1 || size > 4 || stride < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  int known = type == GL_BYTE || type == GL_UNSIGNED_BYTE || type == GL_SHORT || type == GL_UNSIGNED_SHORT || type == GL_INT || type == GL_UNSIGNED_INT
    || (!integer && (type == GL_FLOAT || type == GL_FIXED || type == GL_HALF_FLOAT || type == 0x8D61 || type == GL_INT_2_10_10_10_REV || type == GL_UNSIGNED_INT_2_10_10_10_REV));
  if (!known) { orivon_gl_error (GL_INVALID_ENUM); return; }
  struct orivon_attrib *a = &c->vao->attrib[index];
  a->size = size, a->type = type, a->normalized = normalized, a->integer = integer, a->stride = stride;
  a->pointer = pointer, a->buffer = c->array_buffer;
  if (!a->buffer) return; /* client-side: sent at the draw */
  if (integer) {
    uint32_t *w = orivon_gl_record (OP_glVertexAttribIPointer, 20);
    if (!w) return;
    w[0] = index, w[1] = (uint32_t) size, w[2] = type, w[3] = (uint32_t) stride, w[4] = (uint32_t) (uintptr_t) pointer;
    orivon_gl_end ();
  } else attrib_pointer (OP_glVertexAttribPointer, index, size, type, normalized, stride, (uintptr_t) pointer);
}

GL_APICALL void GL_APIENTRY glVertexAttribPointer (GLuint index, GLint size, GLenum type, GLboolean normalized, GLsizei stride, const void *pointer) {
  set_attrib (index, size, type, normalized, 0, stride, pointer);
}
GL_APICALL void GL_APIENTRY glVertexAttribIPointer (GLuint index, GLint size, GLenum type, GLsizei stride, const void *pointer) {
  set_attrib (index, size, type, 0, 1, stride, pointer);
}

static int client_arrays (void) {
  struct orivon_context *c = orivon_gl_ctx;
  for (int i = 0; i < ORIVON_ATTRIBS; i++) {
    const struct orivon_attrib *a = &c->vao->attrib[i];
    if (a->enabled && !a->buffer && a->pointer) return 1;
  }
  return 0;
}

static void bind (GLenum target, GLuint buffer) {
  uint32_t *w = orivon_gl_record (OP_glBindBuffer, 8);
  if (!w) return;
  w[0] = target, w[1] = buffer;
  orivon_gl_end ();
}
static void stream (GLenum target, const void *data, size_t bytes) {
  uint32_t words[2] = { target, GL_STREAM_DRAW };
  int doubt = orivon_gl_ctx->doubt; /* the library's own buffers: nothing a program asks about */
  orivon_gl_send (OP_glBufferData, words, 2, data, bytes);
  orivon_gl_ctx->doubt = doubt;
}

/* Uploads every client array as far as `vertices` vertices or `instances` instances reach. */
static void upload_arrays (size_t vertices, size_t instances) {
  struct orivon_context *c = orivon_gl_ctx;
  for (int i = 0; i < ORIVON_ATTRIBS; i++) {
    const struct orivon_attrib *a = &c->vao->attrib[i];
    if (!a->enabled || a->buffer || !a->pointer) continue;
    size_t count = a->divisor ? (instances + a->divisor - 1) / a->divisor : vertices;
    if (!count) continue;
    int packed_type = a->type == GL_INT_2_10_10_10_REV || a->type == GL_UNSIGNED_INT_2_10_10_10_REV;
    size_t element = packed_type ? 4 : (size_t) a->size * (size_t) orivon_gl_type_size (a->type), stride = a->stride ? (size_t) a->stride : element;
    bind (GL_ARRAY_BUFFER, ORIVON_STREAM_ARRAY + (GLuint) i);
    if (a->type == GL_FIXED) { /* WebGL has no 16.16 attributes */
      float *f = malloc (count * (size_t) a->size * sizeof *f);
      if (!f) { orivon_gl_error (GL_OUT_OF_MEMORY); continue; }
      for (size_t v = 0; v < count; v++) {
        const int32_t *from = (const void *) ((const uint8_t *) a->pointer + v * stride);
        for (int k = 0; k < a->size; k++) f[v * (size_t) a->size + (size_t) k] = (float) from[k] / 65536.0f;
      }
      stream (GL_ARRAY_BUFFER, f, count * (size_t) a->size * sizeof *f);
      free (f);
      attrib_pointer (OP_glVertexAttribPointer, (GLuint) i, a->size, GL_FLOAT, 0, 0, 0);
      continue;
    }
    /* WebGL wants a stride that is a multiple of the type's size: such an array is packed close first. */
    size_t unit = (size_t) orivon_gl_type_size (a->type);
    const void *data = a->pointer;
    uint8_t *packed = NULL;
    if (stride % unit || stride > 255) {
      if (!(packed = malloc (count * element))) { orivon_gl_error (GL_OUT_OF_MEMORY); continue; }
      for (size_t v = 0; v < count; v++) memcpy (packed + v * element, (const uint8_t *) a->pointer + v * stride, element);
      data = packed, stride = element;
    }
    stream (GL_ARRAY_BUFFER, data, (count - 1) * stride + element);
    free (packed);
    if (a->integer) {
      uint32_t *w = orivon_gl_record (OP_glVertexAttribIPointer, 20);
      if (!w) continue;
      w[0] = (uint32_t) i, w[1] = (uint32_t) a->size, w[2] = a->type, w[3] = (uint32_t) stride, w[4] = 0;
      orivon_gl_end ();
    } else attrib_pointer (OP_glVertexAttribPointer, (GLuint) i, a->size, a->type, a->normalized, (GLsizei) stride, 0);
  }
  bind (GL_ARRAY_BUFFER, c->array_buffer);
}

static void draw_arrays (GLenum mode, GLint first, GLsizei count, GLsizei instances, int instanced) {
  if (!orivon_gl_ctx) return;
  /* WebGL says INVALID_OPERATION of a negative count where no program is current. */
  if (count < 0 || (instanced && instances < 0)) { orivon_gl_error (GL_INVALID_VALUE); return; }
  if (first >= 0 && count > 0 && client_arrays ()) upload_arrays ((size_t) first + (size_t) count, instances > 0 ? (size_t) instances : 0);
  uint32_t *w = orivon_gl_record (instanced ? OP_glDrawArraysInstanced : OP_glDrawArrays, instanced ? 16 : 12);
  if (!w) return;
  w[0] = mode, w[1] = (uint32_t) first, w[2] = (uint32_t) count;
  if (instanced) w[3] = (uint32_t) instances;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDrawArrays (GLenum mode, GLint first, GLsizei count) { draw_arrays (mode, first, count, 1, 0); }
GL_APICALL void GL_APIENTRY glDrawArraysInstanced (GLenum mode, GLint first, GLsizei count, GLsizei instances) { draw_arrays (mode, first, count, instances, 1); }

/* The highest index a draw reads; the restart index, which WebGL always honours, is not one. */
static size_t highest (const uint8_t *indices, GLsizei count, GLenum type) {
  size_t max = 0;
  for (GLsizei i = 0; i < count; i++) {
    uint32_t v = type == GL_UNSIGNED_BYTE ? indices[i] : type == GL_UNSIGNED_SHORT ? ((const uint16_t *) indices)[i] : ((const uint32_t *) indices)[i];
    uint32_t restart = type == GL_UNSIGNED_BYTE ? 0xffu : type == GL_UNSIGNED_SHORT ? 0xffffu : 0xffffffffu;
    if (v != restart && v > max) max = v;
  }
  return max;
}

static void draw_elements (GLenum mode, GLsizei count, GLenum type, const void *indices, GLsizei instances, int instanced) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return;
  if (type != GL_UNSIGNED_BYTE && type != GL_UNSIGNED_SHORT && type != GL_UNSIGNED_INT) { orivon_gl_error (GL_INVALID_ENUM); return; }
  if (count < 0 || (instanced && instances < 0)) { orivon_gl_error (GL_INVALID_VALUE); return; }
  GLuint element = c->vao->element;
  uintptr_t offset = (uintptr_t) indices;
  /* Nothing to draw from the program's memory: WebGL would take its address for an offset into no buffer. */
  if (!element && count == 0) return;
  if (count > 0 && client_arrays ()) {
    const uint8_t *seen = indices;
    size_t vertices = 0;
    if (element) {
      orivon_gl_shared_lock ();
      struct orivon_buffer *b = orivon_gl_buffer (element, 0);
      seen = b && b->shadow && (uint64_t) offset + (uint64_t) count * (uint64_t) orivon_gl_type_size (type) <= (uint64_t) b->size ? b->shadow + offset : NULL;
    }
    if (seen) vertices = highest (seen, count, type) + 1;
    if (element) orivon_gl_shared_unlock ();
    if (vertices) upload_arrays (vertices, instances > 0 ? (size_t) instances : 0);
  }
  if (!element && count > 0 && indices) {
    bind (GL_ELEMENT_ARRAY_BUFFER, ORIVON_STREAM_ELEMENTS);
    stream (GL_ELEMENT_ARRAY_BUFFER, indices, (size_t) count * (size_t) orivon_gl_type_size (type));
    offset = 0;
  }
  uint32_t *w = orivon_gl_record (instanced ? OP_glDrawElementsInstanced : OP_glDrawElements, instanced ? 20 : 16);
  if (w) {
    w[0] = mode, w[1] = (uint32_t) count, w[2] = type, w[3] = (uint32_t) offset;
    if (instanced) w[4] = (uint32_t) instances;
    orivon_gl_end ();
  }
  if (!element && count > 0 && indices) bind (GL_ELEMENT_ARRAY_BUFFER, 0);
}
GL_APICALL void GL_APIENTRY glDrawElements (GLenum mode, GLsizei count, GLenum type, const void *indices) { draw_elements (mode, count, type, indices, 1, 0); }
GL_APICALL void GL_APIENTRY glDrawElementsInstanced (GLenum mode, GLsizei count, GLenum type, const void *indices, GLsizei instances) {
  draw_elements (mode, count, type, indices, instances, 1);
}
GL_APICALL void GL_APIENTRY glDrawRangeElements (GLenum mode, GLuint start, GLuint end, GLsizei count, GLenum type, const void *indices) {
  if (end < start) { orivon_gl_error (GL_INVALID_VALUE); return; }
  draw_elements (mode, count, type, indices, 1, 0);
}

static struct orivon_attrib *attrib_of (GLuint index) {
  if (!orivon_gl_ctx) return NULL;
  if (index >= ORIVON_ATTRIBS) { orivon_gl_error (GL_INVALID_VALUE); return NULL; }
  return &orivon_gl_ctx->vao->attrib[index];
}

static int vertex_attrib (GLuint index, GLenum pname, double *v) {
  struct orivon_attrib *a = attrib_of (index);
  if (!a) return 0;
  switch (pname) {
    case GL_VERTEX_ATTRIB_ARRAY_ENABLED: v[0] = a->enabled; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_SIZE: v[0] = a->size; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_STRIDE: v[0] = a->stride; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_TYPE: v[0] = a->type; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_NORMALIZED: v[0] = a->normalized; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_INTEGER: v[0] = a->integer; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_DIVISOR: v[0] = a->divisor; return 1;
    case GL_VERTEX_ATTRIB_ARRAY_BUFFER_BINDING: v[0] = a->buffer; return 1;
    case GL_CURRENT_VERTEX_ATTRIB: return orivon_gl_get (GET_CURRENT_ATTRIB, index, 0, 0, NULL, 0, v, 4, NULL, 0) == 4 ? 4 : 0;
    default: orivon_gl_error (GL_INVALID_ENUM); return 0;
  }
}
#define GET_ATTRIB(name, T) GL_APICALL void GL_APIENTRY name (GLuint index, GLenum pname, T *params) { \
    double v[4]; int n = vertex_attrib (index, pname, v); for (int i = 0; i < n; i++) params[i] = (T) v[i]; }
GET_ATTRIB (glGetVertexAttribfv, GLfloat)
GET_ATTRIB (glGetVertexAttribiv, GLint)
GET_ATTRIB (glGetVertexAttribIiv, GLint)
GET_ATTRIB (glGetVertexAttribIuiv, GLuint)
GL_APICALL void GL_APIENTRY glGetVertexAttribPointerv (GLuint index, GLenum pname, void **pointer) {
  struct orivon_attrib *a = attrib_of (index);
  if (a && pname == GL_VERTEX_ATTRIB_ARRAY_POINTER) *pointer = (void *) a->pointer;
  else if (a) orivon_gl_error (GL_INVALID_ENUM);
}

static void attrib_value (uint16_t op, GLuint index, const void *v, int n) {
  uint32_t *w = orivon_gl_record (op, 4 + (uint32_t) n * 4);
  if (!w) return;
  w[0] = index;
  memcpy (w + 1, v, (size_t) n * 4);
  orivon_gl_end ();
}
#define ATTRIB_V(name, n, T) GL_APICALL void GL_APIENTRY name (GLuint index, const T *v) { attrib_value (OP_##name, index, v, n); }
ATTRIB_V (glVertexAttrib1fv, 1, GLfloat)
ATTRIB_V (glVertexAttrib2fv, 2, GLfloat)
ATTRIB_V (glVertexAttrib3fv, 3, GLfloat)
ATTRIB_V (glVertexAttrib4fv, 4, GLfloat)
ATTRIB_V (glVertexAttribI4iv, 4, GLint)
ATTRIB_V (glVertexAttribI4uiv, 4, GLuint)
