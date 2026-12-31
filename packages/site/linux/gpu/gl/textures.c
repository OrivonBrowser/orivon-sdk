/* Images: how many bytes of the program's memory a call reads or writes, which is all that has to be known here. */
#include <string.h>
#include "internal.h"

#define FROM_BUFFER 0xfffffffeu

static int components (GLenum format) {
  switch (format) {
    case GL_RG: case GL_RG_INTEGER: case GL_LUMINANCE_ALPHA: return 2;
    case GL_RGB: case GL_RGB_INTEGER: return 3;
    case GL_RGBA: case GL_RGBA_INTEGER: case 0x80E1 /* GL_BGRA_EXT */: return 4;
    default: return 1;
  }
}
static int pixel_bytes (GLenum format, GLenum type) {
  switch (type) {
    case GL_UNSIGNED_SHORT_5_6_5: case GL_UNSIGNED_SHORT_4_4_4_4: case GL_UNSIGNED_SHORT_5_5_5_1: return 2;
    case GL_UNSIGNED_INT_2_10_10_10_REV: case GL_UNSIGNED_INT_10F_11F_11F_REV: case GL_UNSIGNED_INT_5_9_9_9_REV: case GL_UNSIGNED_INT_24_8: return 4;
    case GL_FLOAT_32_UNSIGNED_INT_24_8_REV: return 8;
    default: return components (format) * orivon_gl_type_size (type);
  }
}
size_t orivon_gl_image_bytes (const struct orivon_pixels *p, int width, int height, int depth, GLenum format, GLenum type) {
  if (width <= 0 || height <= 0 || depth <= 0) return 0;
  size_t bpp = (size_t) pixel_bytes (format, type), align = (size_t) (p->alignment ? p->alignment : 4);
  /* In 64 bits, of numbers that may be anything: a sum past any memory is the largest size, not a small one. */
  uint64_t stride = ((uint64_t) (p->row_length ? p->row_length : width) * bpp + align - 1) / align * align;
  double image = (double) stride * (p->image_height ? p->image_height : height);
  double all = p->skip_images * image + (double) p->skip_rows * (double) stride + (double) p->skip_pixels * (double) bpp
    + (depth - 1) * image + (height - 1) * (double) stride + (double) width * (double) bpp;
  return all < (double) SIZE_MAX ? (size_t) all : SIZE_MAX;
}

/* An image record: the call's numbers, then the pixels, or the offset in the unpack buffer and how many bytes from there. */
static void image (uint16_t op, const uint32_t *words, int n, const void *pixels, size_t bytes) {
  if (!orivon_gl_ctx) return;
  if (!orivon_gl_ctx->unpack_buffer) {
    /* A size no image has is refused where it is called, before the pixels: they go only where the program has them. */
    if (pixels && bytes > orivon_gl_reach (pixels)) pixels = NULL;
    orivon_gl_send (op, words, n, pixels, bytes);
    return;
  }
  uint32_t *w = orivon_gl_record (op, (uint32_t) n * 4 + 12);
  if (!w) return;
  memcpy (w, words, (size_t) n * 4);
  w[n] = FROM_BUFFER, w[n + 1] = (uint32_t) (uintptr_t) pixels, w[n + 2] = (uint32_t) bytes;
  orivon_gl_end ();
}
static size_t unpack_bytes (int w, int h, int d, GLenum format, GLenum type, int three) {
  struct orivon_pixels p = orivon_gl_ctx ? orivon_gl_ctx->unpack : (struct orivon_pixels) { 4, 0, 0, 0, 0, 0 };
  if (!three) p.image_height = p.skip_images = 0;
  return orivon_gl_image_bytes (&p, w, h, d, format, type);
}

GL_APICALL void GL_APIENTRY glTexImage2D (GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height, GLint border, GLenum format, GLenum type, const void *pixels) {
  uint32_t w[8] = { target, (uint32_t) level, (uint32_t) internalformat, (uint32_t) width, (uint32_t) height, (uint32_t) border, format, type };
  image (OP_glTexImage2D, w, 8, pixels, unpack_bytes (width, height, 1, format, type, 0));
}
GL_APICALL void GL_APIENTRY glTexSubImage2D (GLenum target, GLint level, GLint x, GLint y, GLsizei width, GLsizei height, GLenum format, GLenum type, const void *pixels) {
  uint32_t w[8] = { target, (uint32_t) level, (uint32_t) x, (uint32_t) y, (uint32_t) width, (uint32_t) height, format, type };
  image (OP_glTexSubImage2D, w, 8, pixels, unpack_bytes (width, height, 1, format, type, 0));
}
GL_APICALL void GL_APIENTRY glTexImage3D (GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height, GLsizei depth, GLint border, GLenum format, GLenum type, const void *pixels) {
  uint32_t w[9] = { target, (uint32_t) level, (uint32_t) internalformat, (uint32_t) width, (uint32_t) height, (uint32_t) depth, (uint32_t) border, format, type };
  image (OP_glTexImage3D, w, 9, pixels, unpack_bytes (width, height, depth, format, type, 1));
}
GL_APICALL void GL_APIENTRY glTexSubImage3D (GLenum target, GLint level, GLint x, GLint y, GLint z, GLsizei width, GLsizei height, GLsizei depth, GLenum format, GLenum type, const void *pixels) {
  uint32_t w[10] = { target, (uint32_t) level, (uint32_t) x, (uint32_t) y, (uint32_t) z, (uint32_t) width, (uint32_t) height, (uint32_t) depth, format, type };
  image (OP_glTexSubImage3D, w, 10, pixels, unpack_bytes (width, height, depth, format, type, 1));
}
GL_APICALL void GL_APIENTRY glCompressedTexImage2D (GLenum target, GLint level, GLenum internalformat, GLsizei width, GLsizei height, GLint border, GLsizei size, const void *data) {
  uint32_t w[6] = { target, (uint32_t) level, internalformat, (uint32_t) width, (uint32_t) height, (uint32_t) border };
  image (OP_glCompressedTexImage2D, w, 6, data, size > 0 ? (size_t) size : 0);
}
GL_APICALL void GL_APIENTRY glCompressedTexSubImage2D (GLenum target, GLint level, GLint x, GLint y, GLsizei width, GLsizei height, GLenum format, GLsizei size, const void *data) {
  uint32_t w[7] = { target, (uint32_t) level, (uint32_t) x, (uint32_t) y, (uint32_t) width, (uint32_t) height, format };
  image (OP_glCompressedTexSubImage2D, w, 7, data, size > 0 ? (size_t) size : 0);
}
GL_APICALL void GL_APIENTRY glCompressedTexImage3D (GLenum target, GLint level, GLenum internalformat, GLsizei width, GLsizei height, GLsizei depth, GLint border, GLsizei size, const void *data) {
  uint32_t w[7] = { target, (uint32_t) level, internalformat, (uint32_t) width, (uint32_t) height, (uint32_t) depth, (uint32_t) border };
  image (OP_glCompressedTexImage3D, w, 7, data, size > 0 ? (size_t) size : 0);
}
GL_APICALL void GL_APIENTRY glCompressedTexSubImage3D (GLenum target, GLint level, GLint x, GLint y, GLint z, GLsizei width, GLsizei height, GLsizei depth, GLenum format, GLsizei size, const void *data) {
  uint32_t w[9] = { target, (uint32_t) level, (uint32_t) x, (uint32_t) y, (uint32_t) z, (uint32_t) width, (uint32_t) height, (uint32_t) depth, format };
  image (OP_glCompressedTexSubImage3D, w, 9, data, size > 0 ? (size_t) size : 0);
}

GL_APICALL void GL_APIENTRY glReadPixels (GLint x, GLint y, GLsizei width, GLsizei height, GLenum format, GLenum type, void *pixels) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return;
  if (width < 0 || height < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  struct orivon_pixels p = c->pack;
  if (!p.alignment) p.alignment = 4;
  size_t bytes = orivon_gl_image_bytes (&p, width, height, 1, format, type);
  if (!c->pack_buffer && pixels && bytes > orivon_gl_reach (pixels)) { orivon_gl_error (GL_INVALID_OPERATION); return; }
  uint32_t words[8] = { (uint32_t) x, (uint32_t) y, (uint32_t) width, (uint32_t) height, format, type, (uint32_t) (uintptr_t) pixels, (uint32_t) bytes };
  if (c->pack_buffer) {
    uint32_t *w = orivon_gl_record (OP_glReadPixels, 36);
    if (!w) return;
    memcpy (w, words, 32), w[8] = 1;
    orivon_gl_end ();
    return;
  }
  int direct = orivon_gl_ring && orivon_ring_direct (orivon_gl_ring);
  if (!direct) {
    if (bytes > ORIVON_RING_REPLY_BYTES) { orivon_gl_error (GL_OUT_OF_MEMORY); return; }
    words[6] = 0;
  }
  uint32_t *w = orivon_gl_record_sync (OP_glReadPixels, 36);
  if (!w) return;
  memcpy (w, words, 32), w[8] = 0;
  int answered = orivon_gl_wait () == 0;
  if (answered && !direct && bytes) memcpy (pixels, orivon_gl_reply (), bytes);
  orivon_gl_done ();
}
