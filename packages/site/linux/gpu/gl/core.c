/* The current context, and how a record of it is sent. */
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <string.h>
#include "internal.h"
#include "../protocol.h"

__thread struct orivon_context *orivon_gl_ctx;
orivon_ring *orivon_gl_ring;

/* Held from the choice of context to the end of its record, so that no other thread's record comes between. */
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static uint32_t last_context, syncs;

orivon_ring *orivon_gl_connect (void) {
  pthread_mutex_lock (&lock);
  if (!orivon_gl_ring || orivon_ring_dead (orivon_gl_ring)) orivon_gl_ring = orivon_ring_open (ORIVON_RING_API_GL, ORIVON_GL_HELLO);
  pthread_mutex_unlock (&lock);
  return orivon_gl_ring;
}

/* As on a driver, each kind of object has names of its own, from 1: what contexts share those of the share group, what they do
 * not those of the context. A fence is a pointer, and the only one of its value in the program. */
static uint32_t *names_of (struct orivon_context *c, uint32_t kind) {
  switch (kind) {
    case IS_SYNC: return &syncs;
    case IS_FRAMEBUFFER: case IS_VERTEX_ARRAY: case IS_QUERY: case IS_TRANSFORM_FEEDBACK: return &c->used[kind];
    case IS_SHADER: return &c->share->used[IS_PROGRAM];
    default: return &c->share->used[kind];
  }
}
uint32_t orivon_gl_name (uint32_t kind) { return __atomic_add_fetch (names_of (orivon_gl_ctx, kind), 1, __ATOMIC_RELAXED); }
/* A program may bind a name it chose itself: none of those is given out later. */
void orivon_gl_name_used (uint32_t kind, GLuint name) {
  if (!orivon_gl_ctx) return;
  uint32_t *used = names_of (orivon_gl_ctx, kind), last = __atomic_load_n (used, __ATOMIC_RELAXED);
  /* Only ever upwards: another thread may be given names meanwhile. */
  while (name > last && name < ORIVON_STREAM_ARRAY && !__atomic_compare_exchange_n (used, &last, name, 1, __ATOMIC_RELAXED, __ATOMIC_RELAXED)) ;
}

/* The calls after which a framebuffer may be complete where it was not, or the other way round. */
static int reshapes (uint16_t op) {
  switch (op) {
    case OP_glFramebufferTexture2D: case OP_glFramebufferTextureLayer: case OP_glFramebufferRenderbuffer: case OP_glTexImage2D:
    case OP_glTexImage3D: case OP_glTexStorage2D: case OP_glTexStorage3D: case OP_glCopyTexImage2D: case OP_glCompressedTexImage2D:
    case OP_glCompressedTexImage3D: case OP_glRenderbufferStorage: case OP_glRenderbufferStorageMultisample: case OP_glGenerateMipmap:
    case OP_glTexParameteri: case OP_glTexParameterf: case OP_ImageTarget: return 1;
    default: return 0;
  }
}

/* The calls of a running frame, whose failing is a fault of the program that it does not ask about at once. */
static int certain (uint16_t op) {
  switch (op) {
    case OP_glDrawArrays: case OP_glDrawArraysInstanced: case OP_glDrawElements: case OP_glDrawElementsInstanced: case OP_glClear:
    case OP_glClearBufferfv: case OP_glClearBufferiv: case OP_glClearBufferuiv: case OP_glClearBufferfi: case OP_glInvalidateSubFramebuffer: case OP_glUniform1f: case OP_glUniform2f:
    case OP_glUniform3f: case OP_glUniform4f: case OP_glUniform1i: case OP_glUniform2i: case OP_glUniform3i: case OP_glUniform4i:
    case OP_glUniform1ui: case OP_glUniform2ui: case OP_glUniform3ui: case OP_glUniform4ui: case OP_glUniform1fv: case OP_glUniform2fv:
    case OP_glUniform3fv: case OP_glUniform4fv: case OP_glUniform1iv: case OP_glUniform2iv: case OP_glUniform3iv: case OP_glUniform4iv:
    case OP_glUniform1uiv: case OP_glUniform2uiv: case OP_glUniform3uiv: case OP_glUniform4uiv: case OP_glUniformMatrix2fv:
    case OP_glUniformMatrix3fv: case OP_glUniformMatrix4fv: case OP_glUniformMatrix2x3fv: case OP_glUniformMatrix3x2fv:
    case OP_glUniformMatrix2x4fv: case OP_glUniformMatrix4x2fv: case OP_glUniformMatrix3x4fv: case OP_glUniformMatrix4x3fv:
    case OP_glUseProgram: case OP_glBindTexture: case OP_glBindBuffer: case OP_glBindBufferBase: case OP_glBindBufferRange:
    case OP_glBindVertexArray: case OP_glBindSampler: case OP_glBindFramebuffer: case OP_glBindRenderbuffer: case OP_glActiveTexture:
    case OP_glEnable: case OP_glDisable: case OP_glViewport: case OP_glScissor: case OP_glColorMask: case OP_glClearColor:
    case OP_glClearDepthf: case OP_glClearStencil: case OP_glBlendColor: case OP_glBlendFunc: case OP_glBlendFuncSeparate:
    case OP_glBlendEquation: case OP_glBlendEquationSeparate: case OP_glCullFace: case OP_glFrontFace: case OP_glDepthFunc:
    case OP_glDepthMask: case OP_glDepthRangef: case OP_glLineWidth: case OP_glPolygonOffset: case OP_glStencilFunc:
    case OP_glStencilFuncSeparate: case OP_glStencilMask: case OP_glStencilMaskSeparate: case OP_glStencilOp:
    case OP_glStencilOpSeparate: case OP_glVertexAttribPointer: case OP_glVertexAttribIPointer: case OP_glEnableVertexAttribArray:
    case OP_glDisableVertexAttribArray: case OP_glVertexAttribDivisor: case OP_glBufferSubData: case OP_glTexSubImage2D:
    case OP_glTexSubImage3D: case OP_glTexParameteri: case OP_glTexParameterf: case OP_glSamplerParameteri:
    case OP_glSamplerParameterf: case OP_glPixelStorei: case OP_glFlush: case OP_glDrawBuffers: case OP_glInvalidateFramebuffer:
    case OP_glBlitFramebuffer: case OP_FenceCreate: case OP_DeleteNamed: case OP_MakeCurrent: case OP_Swap: return 1;
    default: return 0;
  }
}

/* EGL's, where the program has a window: told before the window's framebuffer is first drawn or read in a frame. */
void (*orivon_gl_first_draw) (void);
static int frames (uint16_t op) {
  switch (op) {
    case OP_glDrawArrays: case OP_glDrawArraysInstanced: case OP_glDrawElements: case OP_glDrawElementsInstanced: case OP_glClear:
    case OP_glClearBufferfv: case OP_glClearBufferiv: case OP_glClearBufferuiv: case OP_glClearBufferfi: return GL_FRAMEBUFFER_BINDING;
    case OP_glBlitFramebuffer: return GL_FRAMEBUFFER_BINDING;
    case OP_glReadPixels: case OP_glCopyTexImage2D: case OP_glCopyTexSubImage2D: return GL_READ_FRAMEBUFFER_BINDING;
    default: return 0;
  }
}

static uint32_t *record (struct orivon_context *ctx, uint16_t op, uint16_t flags, uint32_t bytes) {
  if (!orivon_gl_ring) return NULL;
  double bound = 1;
  if (ctx && orivon_gl_first_draw && frames (op) && orivon_gl_kept_get ((GLenum) frames (op), &bound) == 1 && bound == 0) orivon_gl_first_draw ();
  pthread_mutex_lock (&lock);
  if (orivon_gl_ctx && reshapes (op)) __atomic_add_fetch (&orivon_gl_ctx->share->fb_generation, 1, __ATOMIC_RELAXED);
  if (ctx && !certain (op)) ctx->doubt = 1;
  if (ctx && last_context != ctx->id) {
    uint32_t *w = orivon_ring_begin (orivon_gl_ring, OP_MakeCurrent, 0, 12);
    if (!w) goto fail;
    w[0] = ctx->id, w[1] = ctx->draw, w[2] = ctx->read;
    orivon_ring_end (orivon_gl_ring);
    last_context = ctx->id;
  }
  uint32_t *w = orivon_ring_begin (orivon_gl_ring, op, flags, bytes);
  if (w) return w;
fail:
  pthread_mutex_unlock (&lock);
  return NULL;
}

uint32_t *orivon_gl_record (uint16_t op, uint32_t bytes) {
  struct orivon_context *ctx = orivon_gl_ctx;
  if (!ctx) return NULL;
  ctx->dirty = 1;
  return record (ctx, op, 0, bytes);
}
/* A question can leave an error too: glGetError asks again after it. */
uint32_t *orivon_gl_record_sync (uint16_t op, uint32_t bytes) {
  if (!orivon_gl_ctx) return NULL;
  orivon_gl_ctx->dirty = 1;
  return record (orivon_gl_ctx, op, ORIVON_RECORD_SYNC, bytes);
}
uint32_t *orivon_gl_record_plain (uint16_t op, uint16_t flags, uint32_t bytes) {
  uint32_t *w = record (NULL, op, flags, bytes);
  if (w && op == OP_MakeCurrent) last_context = 0;
  return w;
}
void orivon_gl_end (void) {
  orivon_ring_end (orivon_gl_ring);
  pthread_mutex_unlock (&lock);
}
int orivon_gl_wait (void) { return orivon_ring_wait (orivon_gl_ring); }
void orivon_gl_done (void) {
  orivon_ring_unlock (orivon_gl_ring);
  pthread_mutex_unlock (&lock);
}
const void *orivon_gl_reply (void) { return orivon_ring_reply (orivon_gl_ring); }
/* The next record of any context says which it is again (a context or surface changed). */
void orivon_gl_forget (struct orivon_context *ctx) {
  if (ctx && last_context == ctx->id) last_context = 0;
}

void orivon_gl_error (GLenum error) {
  if (orivon_gl_ctx && !orivon_gl_ctx->error) orivon_gl_ctx->error = error;
}

void orivon_gl_say_once (int *said, const char *what) {
  if (!*said) fprintf (stderr, "orivon-gl: %s\n", what);
  *said = 1;
}

/* A count that is wrong may name more bytes than the program has memory: none of them is read. */
size_t orivon_gl_reach (const void *from) {
#ifdef __wasm__
  return (size_t) ((uint64_t) __builtin_wasm_memory_size (0) * 65536 - (uintptr_t) from);
#else
  (void) from;
  return SIZE_MAX;
#endif
}

void orivon_gl_send (uint16_t op, const uint32_t *words, int n, const void *data, size_t bytes) {
  static int said;
  if (data && bytes > orivon_gl_reach (data)) { orivon_gl_error (GL_OUT_OF_MEMORY); return; }
  int far = data && bytes > ORIVON_RING_INLINE_MAX;
  if (far && !(orivon_gl_ring && orivon_ring_direct (orivon_gl_ring))) {
    orivon_gl_say_once (&said, "data over 64 KiB cannot be read where this program's memory is not shared with the display");
    orivon_gl_error (GL_OUT_OF_MEMORY);
    return;
  }
  uint32_t inl = data && !far ? (uint32_t) bytes : 0;
  uint32_t *w = far ? orivon_gl_record_sync (op, (uint32_t) n * 4 + 8) : orivon_gl_record (op, (uint32_t) n * 4 + 8 + inl);
  if (!w) return;
  memcpy (w, words, (size_t) n * 4);
  w[n] = data ? (uint32_t) bytes : ORIVON_NULL_DATA;
  w[n + 1] = far ? (uint32_t) (uintptr_t) data : 0;
  if (inl) memcpy (w + n + 2, data, inl);
  if (far) {
    orivon_gl_wait ();
    orivon_gl_done ();
  } else orivon_gl_end ();
}

/* The answer: two counts, the numbers as doubles, the text. */
int orivon_gl_get (uint32_t kind, uint32_t a, uint32_t b, uint32_t c, const void *data, size_t bytes, double *out, int max, char *text, int text_max) {
  if (text && text_max > 0) text[0] = 0;
  if (bytes > ORIVON_RING_INLINE_MAX) return -1;
  uint32_t *w = orivon_gl_record_sync (OP_Get, 16 + 8 + (uint32_t) bytes);
  if (!w) return -1;
  w[0] = kind, w[1] = a, w[2] = b, w[3] = c, w[4] = (uint32_t) bytes, w[5] = 0;
  if (bytes) memcpy (w + 6, data, bytes);
  int count = -1;
  if (orivon_gl_wait () == 0) {
    const uint32_t *head = orivon_gl_reply ();
    const uint8_t *numbers = (const uint8_t *) orivon_gl_reply () + 8;
    count = (int) head[0];
    if (out) memcpy (out, numbers, 8u * (size_t) (count < max ? count : max));
    if (text && text_max > 0) {
      int len = (int) head[1] < text_max - 1 ? (int) head[1] : text_max - 1;
      memcpy (text, numbers + 8 * count, (size_t) len);
      text[len] = 0;
    }
  }
  orivon_gl_done ();
  return count;
}
