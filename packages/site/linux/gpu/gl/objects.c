/* Names. They are the library's to give (core.c): the Worker makes the object when a record first names it. */
#include <stdlib.h>
#include "internal.h"

static void gen (uint32_t kind, GLsizei n, GLuint *names) {
  if (!orivon_gl_ctx) return;
  if (n < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  for (GLsizei i = 0; i < n; i++) names[i] = orivon_gl_name (kind);
}
/* Delete records carry the kind and the names. */
static void destroy (uint32_t kind, GLsizei n, const GLuint *names) {
  if (!orivon_gl_ctx) return;
  if (n < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  for (GLsizei i = 0; i < n; i++) orivon_gl_kept_deleted (kind, names[i]);
  for (GLsizei at = 0; at < n; at += 1024) {
    uint32_t words[1] = { kind };
    orivon_gl_send (OP_DeleteNamed, words, 1, names + at, 4u * (size_t) (n - at > 1024 ? 1024 : n - at));
  }
}

GL_APICALL void GL_APIENTRY glGenBuffers (GLsizei n, GLuint *v) { gen (IS_BUFFER, n, v); }
GL_APICALL void GL_APIENTRY glGenTextures (GLsizei n, GLuint *v) { gen (IS_TEXTURE, n, v); }
GL_APICALL void GL_APIENTRY glGenFramebuffers (GLsizei n, GLuint *v) { gen (IS_FRAMEBUFFER, n, v); }
GL_APICALL void GL_APIENTRY glGenRenderbuffers (GLsizei n, GLuint *v) { gen (IS_RENDERBUFFER, n, v); }
GL_APICALL void GL_APIENTRY glGenVertexArrays (GLsizei n, GLuint *v) { gen (IS_VERTEX_ARRAY, n, v); }
GL_APICALL void GL_APIENTRY glGenQueries (GLsizei n, GLuint *v) { gen (IS_QUERY, n, v); }
/* A sampler is one from the call that names it (the other kinds from their first bind): setting a default makes it. */
GL_APICALL void GL_APIENTRY glGenSamplers (GLsizei n, GLuint *v) {
  gen (IS_SAMPLER, n, v);
  for (GLsizei i = 0; i < n; i++) glSamplerParameteri (v[i], GL_TEXTURE_MIN_FILTER, GL_NEAREST_MIPMAP_LINEAR);
}
GL_APICALL void GL_APIENTRY glGenTransformFeedbacks (GLsizei n, GLuint *v) { gen (IS_TRANSFORM_FEEDBACK, n, v); }

GL_APICALL void GL_APIENTRY glDeleteBuffers (GLsizei n, const GLuint *v) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c || n < 0) { destroy (IS_BUFFER, n, v); return; }
  for (GLsizei i = 0; i < n; i++) {
    GLuint id = v[i];
    if (!id) continue;
    GLuint *slots[] = { &c->array_buffer, &c->vao->element, &c->copy_read, &c->copy_write, &c->pack_buffer, &c->unpack_buffer, &c->uniform_buffer, &c->feedback_buffer };
    for (size_t k = 0; k < sizeof slots / sizeof *slots; k++)
      if (*slots[k] == id) *slots[k] = 0;
    for (int k = 0; k < ORIVON_ATTRIBS; k++)
      if (c->vao->attrib[k].buffer == id) c->vao->attrib[k].buffer = 0, c->vao->attrib[k].pointer = NULL;
    orivon_gl_shared_lock ();
    for (struct orivon_buffer **at = &c->share->buffers[id % 64]; *at; at = &(*at)->next)
      if ((*at)->id == id) {
        struct orivon_buffer *b = *at;
        *at = b->next;
        orivon_gl_unmap (b);
        free (b->shadow), free (b);
        break;
      }
    orivon_gl_shared_unlock ();
  }
  destroy (IS_BUFFER, n, v);
}
GL_APICALL void GL_APIENTRY glDeleteVertexArrays (GLsizei n, const GLuint *v) {
  struct orivon_context *c = orivon_gl_ctx;
  for (GLsizei i = 0; c && i < n; i++)
    for (struct orivon_vao **at = &c->vaos; *at; at = &(*at)->next)
      if ((*at)->id == v[i]) {
        struct orivon_vao *a = *at;
        if (c->vao == a) c->vao = &c->default_vao;
        *at = a->next;
        free (a);
        break;
      }
  destroy (IS_VERTEX_ARRAY, n, v);
}
GL_APICALL void GL_APIENTRY glDeleteTextures (GLsizei n, const GLuint *v) { destroy (IS_TEXTURE, n, v); }
GL_APICALL void GL_APIENTRY glDeleteFramebuffers (GLsizei n, const GLuint *v) { destroy (IS_FRAMEBUFFER, n, v); }
GL_APICALL void GL_APIENTRY glDeleteRenderbuffers (GLsizei n, const GLuint *v) { destroy (IS_RENDERBUFFER, n, v); }
GL_APICALL void GL_APIENTRY glDeleteQueries (GLsizei n, const GLuint *v) { destroy (IS_QUERY, n, v); }
GL_APICALL void GL_APIENTRY glDeleteSamplers (GLsizei n, const GLuint *v) { destroy (IS_SAMPLER, n, v); }
GL_APICALL void GL_APIENTRY glDeleteTransformFeedbacks (GLsizei n, const GLuint *v) { destroy (IS_TRANSFORM_FEEDBACK, n, v); }

static GLuint create (uint16_t op, uint32_t type) {
  if (!orivon_gl_ctx) return 0;
  GLuint name = orivon_gl_name (IS_PROGRAM); /* shaders and programs share their names */
  uint32_t *w = orivon_gl_record (op, 8);
  if (!w) return 0;
  w[0] = name, w[1] = type;
  orivon_gl_end ();
  return name;
}
GL_APICALL GLuint GL_APIENTRY glCreateProgram (void) { return create (OP_glCreateProgram, 0); }
GL_APICALL GLuint GL_APIENTRY glCreateShader (GLenum type) {
  if (type != GL_VERTEX_SHADER && type != GL_FRAGMENT_SHADER) { orivon_gl_error (GL_INVALID_ENUM); return 0; }
  return create (OP_glCreateShader, type);
}

static GLboolean is (uint32_t kind, GLuint name) {
  double v = 0;
  return name && orivon_gl_get (GET_IS, kind, name, 0, NULL, 0, &v, 1, NULL, 0) == 1 && v != 0;
}
GL_APICALL GLboolean GL_APIENTRY glIsBuffer (GLuint n) { return is (IS_BUFFER, n); }
GL_APICALL GLboolean GL_APIENTRY glIsTexture (GLuint n) { return is (IS_TEXTURE, n); }
GL_APICALL GLboolean GL_APIENTRY glIsFramebuffer (GLuint n) { return is (IS_FRAMEBUFFER, n); }
GL_APICALL GLboolean GL_APIENTRY glIsRenderbuffer (GLuint n) { return is (IS_RENDERBUFFER, n); }
GL_APICALL GLboolean GL_APIENTRY glIsShader (GLuint n) { return is (IS_SHADER, n); }
GL_APICALL GLboolean GL_APIENTRY glIsProgram (GLuint n) { return is (IS_PROGRAM, n); }
GL_APICALL GLboolean GL_APIENTRY glIsSampler (GLuint n) { return is (IS_SAMPLER, n); }
GL_APICALL GLboolean GL_APIENTRY glIsQuery (GLuint n) { return is (IS_QUERY, n); }
GL_APICALL GLboolean GL_APIENTRY glIsVertexArray (GLuint n) { return is (IS_VERTEX_ARRAY, n); }
GL_APICALL GLboolean GL_APIENTRY glIsTransformFeedback (GLuint n) { return is (IS_TRANSFORM_FEEDBACK, n); }
GL_APICALL GLboolean GL_APIENTRY glIsSync (GLsync s) { return is (IS_SYNC, (GLuint) (uintptr_t) s); }

GL_APICALL GLsync GL_APIENTRY glFenceSync (GLenum condition, GLbitfield flags) {
  if (!orivon_gl_ctx) return 0;
  if (condition != GL_SYNC_GPU_COMMANDS_COMPLETE) { orivon_gl_error (GL_INVALID_ENUM); return 0; }
  if (flags) { orivon_gl_error (GL_INVALID_VALUE); return 0; }
  GLuint name = orivon_gl_name (IS_SYNC);
  uint32_t *w = orivon_gl_record (OP_FenceCreate, 4);
  if (!w) return 0;
  w[0] = name;
  orivon_gl_end ();
  orivon_gl_know (IS_SYNC, name, GL_SYNC_FENCE);
  return (GLsync) (uintptr_t) name;
}
GL_APICALL void GL_APIENTRY glDeleteSync (GLsync sync) {
  GLuint name = (GLuint) (uintptr_t) sync;
  if (name) destroy (IS_SYNC, 1, &name);
}
/* What a program hands over is copied at the call, so a fence has passed as soon as it can be asked about, and nothing it
 * may then reuse is still being read. Only reading a result back waits, in the call that reads it. */
static int fence (GLsync sync) { return orivon_gl_known (IS_SYNC, (GLuint) (uintptr_t) sync) == GL_SYNC_FENCE; }
GL_APICALL GLenum GL_APIENTRY glClientWaitSync (GLsync sync, GLbitfield flags, GLuint64 timeout) {
  (void) timeout;
  if (fence (sync) && !(flags & ~(GLbitfield) GL_SYNC_FLUSH_COMMANDS_BIT)) return GL_ALREADY_SIGNALED;
  orivon_gl_error (GL_INVALID_VALUE);
  return GL_WAIT_FAILED;
}
/* One queue: what comes after is after already. */
GL_APICALL void GL_APIENTRY glWaitSync (GLsync sync, GLbitfield flags, GLuint64 timeout) { (void) sync, (void) flags, (void) timeout; }
GL_APICALL void GL_APIENTRY glGetSynciv (GLsync sync, GLenum pname, GLsizei bufSize, GLsizei *length, GLint *values) {
  GLint v = pname == GL_OBJECT_TYPE ? GL_SYNC_FENCE : pname == GL_SYNC_STATUS ? GL_SIGNALED : pname == GL_SYNC_CONDITION ? GL_SYNC_GPU_COMMANDS_COMPLETE : 0;
  if (!fence (sync)) { orivon_gl_error (GL_INVALID_VALUE); return; }
  if (!v && pname != GL_SYNC_FLAGS) { orivon_gl_error (GL_INVALID_ENUM); return; }
  if (bufSize > 0) values[0] = v;
  if (length) *length = bufSize > 0;
}
GL_APICALL void GL_APIENTRY glFinish (void) { orivon_gl_get (GET_FINISH, 0, 0, 0, NULL, 0, NULL, 0, NULL, 0); }
