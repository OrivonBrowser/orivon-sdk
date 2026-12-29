/* Bindings the library must know: where a pointer is an offset, and where client-side arrays go. */
#include <stdlib.h>
#include <string.h>
#include "internal.h"

GLuint *orivon_gl_binding (GLenum target) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return NULL;
  switch (target) {
    case GL_ARRAY_BUFFER: return &c->array_buffer;
    case GL_ELEMENT_ARRAY_BUFFER: return &c->vao->element;
    case GL_COPY_READ_BUFFER: return &c->copy_read;
    case GL_COPY_WRITE_BUFFER: return &c->copy_write;
    case GL_PIXEL_PACK_BUFFER: return &c->pack_buffer;
    case GL_PIXEL_UNPACK_BUFFER: return &c->unpack_buffer;
    case GL_UNIFORM_BUFFER: return &c->uniform_buffer;
    case GL_TRANSFORM_FEEDBACK_BUFFER: return &c->feedback_buffer;
    default: return NULL;
  }
}

struct orivon_buffer *orivon_gl_buffer (GLuint id, int make) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c || !id) return NULL;
  struct orivon_buffer **at = &c->share->buffers[id % 64];
  struct orivon_buffer *b;
  pthread_mutex_lock (&orivon_gl_names);
  for (b = *at; b && b->id != id; b = b->next) ;
  if (!b && make && (b = calloc (1, sizeof *b))) b->id = id, b->usage = GL_STATIC_DRAW, b->next = *at, *at = b;
  pthread_mutex_unlock (&orivon_gl_names);
  return b;
}

void orivon_gl_track_BindBuffer (GLenum target, GLuint buffer) {
  GLuint *slot = orivon_gl_binding (target);
  if (slot) *slot = buffer;
  orivon_gl_name_used (buffer);
}
void orivon_gl_track_BindBufferBase (GLenum target, GLuint index, GLuint buffer) {
  (void) index;
  orivon_gl_track_BindBuffer (target, buffer);
}
void orivon_gl_track_BindBufferRange (GLenum target, GLuint index, GLuint buffer, GLintptr offset, GLsizeiptr size) {
  (void) index, (void) offset, (void) size;
  orivon_gl_track_BindBuffer (target, buffer);
}
/* The library's copy of an element buffer follows what the card copies into it, or goes where it cannot. */
void orivon_gl_track_CopyBufferSubData (GLenum from, GLenum to, GLintptr at, GLintptr into, GLsizeiptr size) {
  GLuint *read = orivon_gl_binding (from), *write = orivon_gl_binding (to);
  struct orivon_buffer *r = read ? orivon_gl_buffer (*read, 0) : NULL, *w = write ? orivon_gl_buffer (*write, 0) : NULL;
  if (!w || !w->shadow || at < 0 || into < 0 || size < 0 || into > w->size - size) return;
  if (r && r->shadow && at <= r->size - size) memmove (w->shadow + into, r->shadow + at, (size_t) size);
  else free (w->shadow), w->shadow = NULL;
}
void orivon_gl_track_BindVertexArray (GLuint array) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return;
  struct orivon_vao *v = &c->default_vao;
  if (array) {
    for (v = c->vaos; v && v->id != array; v = v->next) {}
    if (!v) {
      if (!(v = calloc (1, sizeof *v))) return;
      v->id = array, v->next = c->vaos, c->vaos = v;
      for (int i = 0; i < ORIVON_ATTRIBS; i++) v->attrib[i].size = 4, v->attrib[i].type = GL_FLOAT;
    }
  }
  c->vao = v;
}
void orivon_gl_track_PixelStorei (GLenum pname, GLint param) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return;
  if (pname == GL_UNPACK_ALIGNMENT) c->unpack.alignment = param;
  else if (pname == GL_UNPACK_ROW_LENGTH) c->unpack.row_length = param;
  else if (pname == GL_UNPACK_SKIP_ROWS) c->unpack.skip_rows = param;
  else if (pname == GL_UNPACK_SKIP_PIXELS) c->unpack.skip_pixels = param;
  else if (pname == GL_UNPACK_IMAGE_HEIGHT) c->unpack.image_height = param;
  else if (pname == GL_UNPACK_SKIP_IMAGES) c->unpack.skip_images = param;
  else if (pname == GL_PACK_ALIGNMENT) c->pack.alignment = param;
  else if (pname == GL_PACK_ROW_LENGTH) c->pack.row_length = param;
  else if (pname == GL_PACK_SKIP_ROWS) c->pack.skip_rows = param;
  else if (pname == GL_PACK_SKIP_PIXELS) c->pack.skip_pixels = param;
}
void orivon_gl_track_VertexAttribDivisor (GLuint index, GLuint divisor) {
  if (orivon_gl_ctx && index < ORIVON_ATTRIBS) orivon_gl_ctx->vao->attrib[index].divisor = divisor;
}
void orivon_gl_track_EnableVertexAttribArray (GLuint index) {
  if (orivon_gl_ctx && index < ORIVON_ATTRIBS) orivon_gl_ctx->vao->attrib[index].enabled = 1;
}
void orivon_gl_track_DisableVertexAttribArray (GLuint index) {
  if (orivon_gl_ctx && index < ORIVON_ATTRIBS) orivon_gl_ctx->vao->attrib[index].enabled = 0;
}
void orivon_gl_forget_locations (GLuint program) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return;
  pthread_mutex_lock (&orivon_gl_names);
  for (int i = 0; i < 64; i++)
    for (struct orivon_location **at = &c->share->locations[i]; *at;) {
      struct orivon_location *l = *at;
      if (l->program == program) *at = l->next, free (l);
      else at = &l->next;
    }
  pthread_mutex_unlock (&orivon_gl_names);
}
void orivon_gl_track_LinkProgram (GLuint program) {
  struct orivon_name *n = orivon_gl_named (program, 0);
  if (n) n->linked = 0;
  orivon_gl_forget_locations (program);
}
void orivon_gl_track_DeleteProgram (GLuint program) { orivon_gl_forget_locations (program); }
