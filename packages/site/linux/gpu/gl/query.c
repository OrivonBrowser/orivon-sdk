/* What a program asks. What never changes is asked once. */
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include "internal.h"

static const GLenum constants[] = {
  GL_MAX_TEXTURE_SIZE, GL_MAX_CUBE_MAP_TEXTURE_SIZE, GL_MAX_3D_TEXTURE_SIZE, GL_MAX_ARRAY_TEXTURE_LAYERS, GL_MAX_RENDERBUFFER_SIZE,
  GL_MAX_VERTEX_ATTRIBS, GL_MAX_VERTEX_UNIFORM_VECTORS, GL_MAX_VARYING_VECTORS, GL_MAX_FRAGMENT_UNIFORM_VECTORS, GL_MAX_TEXTURE_IMAGE_UNITS,
  GL_MAX_VERTEX_TEXTURE_IMAGE_UNITS, GL_MAX_COMBINED_TEXTURE_IMAGE_UNITS, GL_MAX_DRAW_BUFFERS, GL_MAX_COLOR_ATTACHMENTS, GL_MAX_SAMPLES,
  GL_MAX_UNIFORM_BUFFER_BINDINGS, GL_MAX_UNIFORM_BLOCK_SIZE, GL_UNIFORM_BUFFER_OFFSET_ALIGNMENT, GL_MAX_ELEMENTS_INDICES,
  GL_MAX_ELEMENTS_VERTICES, GL_SUBPIXEL_BITS, GL_MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS,
};
#define CONSTANTS (sizeof constants / sizeof *constants)
static double constant_value[CONSTANTS];
static int constant_known[CONSTANTS];

/* The values of a pname: the count, or -1. */
static int values (GLenum pname, double *v) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return -1;
  int kept = orivon_gl_kept_get (pname, v);
  if (kept >= 0) return kept;
  const GLuint *binding = NULL;
  switch (pname) {
    case GL_MAJOR_VERSION: v[0] = 3; return 1;
    case GL_MINOR_VERSION: case GL_NUM_PROGRAM_BINARY_FORMATS: case GL_NUM_SHADER_BINARY_FORMATS: v[0] = 0; return 1;
    case GL_SHADER_COMPILER: v[0] = 1; return 1;
    /* What is recorded goes on its way when another context is made current (GL_KHR_context_flush_control). */
    case 0x82FB /* GL_CONTEXT_RELEASE_BEHAVIOR */: v[0] = 0x82FC /* GL_CONTEXT_RELEASE_BEHAVIOR_FLUSH */; return 1;
    case GL_PROGRAM_BINARY_FORMATS: case GL_SHADER_BINARY_FORMATS: return 0;
    case GL_UNPACK_ALIGNMENT: v[0] = c->unpack.alignment; return 1;
    case GL_UNPACK_ROW_LENGTH: v[0] = c->unpack.row_length; return 1;
    case GL_UNPACK_SKIP_ROWS: v[0] = c->unpack.skip_rows; return 1;
    case GL_UNPACK_SKIP_PIXELS: v[0] = c->unpack.skip_pixels; return 1;
    case GL_UNPACK_IMAGE_HEIGHT: v[0] = c->unpack.image_height; return 1;
    case GL_UNPACK_SKIP_IMAGES: v[0] = c->unpack.skip_images; return 1;
    case GL_PACK_ALIGNMENT: v[0] = c->pack.alignment; return 1;
    case GL_PACK_ROW_LENGTH: v[0] = c->pack.row_length; return 1;
    case GL_PACK_SKIP_ROWS: v[0] = c->pack.skip_rows; return 1;
    case GL_PACK_SKIP_PIXELS: v[0] = c->pack.skip_pixels; return 1;
    case GL_ARRAY_BUFFER_BINDING: binding = &c->array_buffer; break;
    case GL_ELEMENT_ARRAY_BUFFER_BINDING: binding = &c->vao->element; break;
    case GL_PIXEL_PACK_BUFFER_BINDING: binding = &c->pack_buffer; break;
    case GL_PIXEL_UNPACK_BUFFER_BINDING: binding = &c->unpack_buffer; break;
    case GL_COPY_READ_BUFFER_BINDING: binding = &c->copy_read; break;
    case GL_COPY_WRITE_BUFFER_BINDING: binding = &c->copy_write; break;
    case GL_VERTEX_ARRAY_BINDING: binding = &c->vao->id; break;
    case GL_UNIFORM_BUFFER_BINDING: binding = &c->uniform_buffer; break;
    default: break;
  }
  if (binding) { v[0] = *binding; return 1; }
  if (pname == GL_NUM_EXTENSIONS) { glGetStringi (GL_EXTENSIONS, 0); v[0] = c->extension_count; return 1; }
  for (size_t i = 0; i < CONSTANTS; i++)
    if (constants[i] == pname) {
      if (!constant_known[i] && orivon_gl_get (GET_PARAM, pname, 0, 0, NULL, 0, &constant_value[i], 1, NULL, 0) != 1) return -1;
      constant_known[i] = 1, v[0] = constant_value[i];
      return 1;
    }
  int n = orivon_gl_get (GET_PARAM, pname, 0, 0, NULL, 0, v, 64, NULL, 0);
  orivon_gl_kept_learn (pname, v, n);
  return n;
}

int orivon_gl_limit (GLenum pname) {
  double v[64];
  return values (pname, v) == 1 ? (int) v[0] : 0;
}

/* A value too large for the type asked for is its nearest one (MAX_ELEMENT_INDEX, a stencil mask of all ones), and a
 * colour or depth, which is 0 to 1, spans the integers. */
static int scaled (GLenum pname) { return pname == GL_COLOR_CLEAR_VALUE || pname == GL_BLEND_COLOR || pname == GL_DEPTH_CLEAR_VALUE || pname == GL_DEPTH_RANGE; }
static int64_t nearest (double v, int64_t most) {
  if (v >= (double) most) return most;
  if (v <= -(double) most - 1) return -most - 1;
  return (int64_t) (v < 0 ? v - 0.5 : v + 0.5);
}
GL_APICALL void GL_APIENTRY glGetIntegerv (GLenum pname, GLint *data) {
  double v[64];
  int n = values (pname, v);
  for (int i = 0; i < n; i++) data[i] = (GLint) nearest (scaled (pname) ? v[i] * INT32_MAX : v[i], INT32_MAX);
}
GL_APICALL void GL_APIENTRY glGetInteger64v (GLenum pname, GLint64 *data) {
  double v[64];
  int n = values (pname, v);
  for (int i = 0; i < n; i++) data[i] = (GLint64) nearest (scaled (pname) ? v[i] * INT32_MAX : v[i], INT64_MAX);
}
GL_APICALL void GL_APIENTRY glGetFloatv (GLenum pname, GLfloat *data) {
  double v[64];
  int n = values (pname, v);
  for (int i = 0; i < n; i++) data[i] = (GLfloat) v[i];
}
GL_APICALL void GL_APIENTRY glGetBooleanv (GLenum pname, GLboolean *data) {
  double v[64];
  int n = values (pname, v);
  for (int i = 0; i < n; i++) data[i] = v[i] != 0;
}
static int indexed (GLenum pname, GLuint index, double *v) { return orivon_gl_get (GET_INDEXED, pname, index, 0, NULL, 0, v, 1, NULL, 0); }
GL_APICALL void GL_APIENTRY glGetIntegeri_v (GLenum target, GLuint index, GLint *data) {
  double v;
  if (indexed (target, index, &v) == 1) *data = (GLint) nearest (v, INT32_MAX);
}
GL_APICALL void GL_APIENTRY glGetInteger64i_v (GLenum target, GLuint index, GLint64 *data) {
  double v;
  if (indexed (target, index, &v) == 1) *data = (GLint64) v;
}

GL_APICALL GLenum GL_APIENTRY glGetError (void) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return GL_NO_ERROR;
  GLenum error = c->error;
  if (error) { c->error = 0; return error; }
  if ((error = orivon_ring_take_error (orivon_gl_ring)) != 0) return error;
  /* In a running frame nothing is waited for: what its draws left is told after the next swap. */
  if (c->presenting && !c->doubt) orivon_ring_ask_errors (orivon_gl_ring);
  if (!c->dirty || (c->presenting && !c->doubt)) return GL_NO_ERROR;
  double v = 0;
  if (orivon_gl_get (GET_ERROR, 0, 0, 0, NULL, 0, &v, 1, NULL, 0) != 1) return GL_NO_ERROR;
  c->dirty = c->doubt = v != 0; /* there may be another */
  return (GLenum) v;
}

static void extensions (struct orivon_context *c) {
  if (c->extensions) return;
  char *text = calloc (1, 8192);
  if (!text || orivon_gl_get (GET_EXTENSIONS, c->version, 0, 0, NULL, 0, NULL, 0, text, 8192) < 0) { free (text); return; }
  c->extensions = text;
  char *copy = strdup (text), *save = NULL;
  for (char *s = copy ? strtok_r (copy, " ", &save) : NULL; s && c->extension_count < 64; s = strtok_r (NULL, " ", &save))
    c->extension_list[c->extension_count++] = s;
}

GL_APICALL const GLubyte *GL_APIENTRY glGetString (GLenum name) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return NULL;
  switch (name) {
    case GL_VENDOR: return (const GLubyte *) "Orivon";
    case GL_RENDERER: return (const GLubyte *) "WebGL 2.0";
    case GL_VERSION: return (const GLubyte *) (c->version >= 3 ? "OpenGL ES 3.0 Orivon" : "OpenGL ES 3.0 Orivon (asked as 2.0)");
    case GL_SHADING_LANGUAGE_VERSION: return (const GLubyte *) "OpenGL ES GLSL ES 3.00";
    case GL_EXTENSIONS: extensions (c); return (const GLubyte *) (c->extensions ? c->extensions : "");
    default: orivon_gl_error (GL_INVALID_ENUM); return NULL;
  }
}
GL_APICALL const GLubyte *GL_APIENTRY glGetStringi (GLenum name, GLuint index) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return NULL;
  if (name != GL_EXTENSIONS) { orivon_gl_error (GL_INVALID_ENUM); return NULL; }
  extensions (c);
  if (index >= (GLuint) c->extension_count) { orivon_gl_error (GL_INVALID_VALUE); return NULL; }
  return (const GLubyte *) c->extension_list[index];
}

#define ONE(kind, a, b, c) orivon_gl_get (kind, a, b, c, NULL, 0, &v, 1, NULL, 0) == 1
GL_APICALL GLboolean GL_APIENTRY glIsEnabled (GLenum cap) {
  double v = 0;
  if (orivon_gl_kept_is_cap (cap) && orivon_gl_kept_get (cap, &v) == 1) return v != 0;
  return (ONE (GET_IS_ENABLED, cap, 0, 0)) && v != 0;
}
/* Asked once for a framebuffer, until a call that can change the answer (core.c). */
GL_APICALL GLenum GL_APIENTRY glCheckFramebufferStatus (GLenum target) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return 0;
  double v = 0, name = 0;
  int known = orivon_gl_kept_get (target == GL_READ_FRAMEBUFFER ? GL_READ_FRAMEBUFFER_BINDING : GL_FRAMEBUFFER_BINDING, &name) == 1
    && (target == GL_FRAMEBUFFER || target == GL_DRAW_FRAMEBUFFER || target == GL_READ_FRAMEBUFFER);
  uint32_t generation = __atomic_load_n (&c->share->fb_generation, __ATOMIC_RELAXED);
  struct orivon_kept *k = &c->kept;
  for (int i = 0; known && i < 8; i++)
    if (k->status[i].status && k->status[i].name == (GLuint) name && k->status[i].generation == generation && k->status[i].draw == c->draw) return k->status[i].status;
  if (!(ONE (GET_FRAMEBUFFER_STATUS, target, 0, 0))) return 0;
  if (known) {
    int i = k->status_at++ & 7;
    k->status[i].name = (GLuint) name, k->status[i].generation = generation, k->status[i].draw = c->draw, k->status[i].status = (GLenum) v;
  }
  return (GLenum) v;
}
GL_APICALL void GL_APIENTRY glGetRenderbufferParameteriv (GLenum target, GLenum pname, GLint *params) {
  double v;
  if (ONE (GET_RENDERBUFFER_PARAM, target, pname, 0)) *params = (GLint) v;
}
GL_APICALL void GL_APIENTRY glGetFramebufferAttachmentParameteriv (GLenum target, GLenum attachment, GLenum pname, GLint *params) {
  double v;
  if (ONE (GET_ATTACHMENT, target, attachment, pname)) *params = (GLint) v;
}
GL_APICALL void GL_APIENTRY glGetTexParameteriv (GLenum target, GLenum pname, GLint *params) {
  double v;
  if (ONE (GET_TEX_PARAM, target, pname, 0)) *params = (GLint) nearest (v, INT32_MAX);
}
GL_APICALL void GL_APIENTRY glGetTexParameterfv (GLenum target, GLenum pname, GLfloat *params) {
  double v;
  if (ONE (GET_TEX_PARAM, target, pname, 0)) *params = (GLfloat) v;
}
GL_APICALL void GL_APIENTRY glGetSamplerParameteriv (GLuint sampler, GLenum pname, GLint *params) {
  double v;
  if (ONE (GET_SAMPLER_PARAM, sampler, pname, 0)) *params = (GLint) nearest (v, INT32_MAX);
}
GL_APICALL void GL_APIENTRY glGetSamplerParameterfv (GLuint sampler, GLenum pname, GLfloat *params) {
  double v;
  if (ONE (GET_SAMPLER_PARAM, sampler, pname, 0)) *params = (GLfloat) v;
}
GL_APICALL void GL_APIENTRY glTexParameterfv (GLenum target, GLenum pname, const GLfloat *params) { glTexParameterf (target, pname, params[0]); }
GL_APICALL void GL_APIENTRY glTexParameteriv (GLenum target, GLenum pname, const GLint *params) { glTexParameteri (target, pname, params[0]); }
GL_APICALL void GL_APIENTRY glSamplerParameterfv (GLuint sampler, GLenum pname, const GLfloat *params) { glSamplerParameterf (sampler, pname, params[0]); }
GL_APICALL void GL_APIENTRY glSamplerParameteriv (GLuint sampler, GLenum pname, const GLint *params) { glSamplerParameteri (sampler, pname, params[0]); }

GL_APICALL void GL_APIENTRY glGetShaderPrecisionFormat (GLenum shadertype, GLenum precisiontype, GLint *range, GLint *precision) {
  double v[3];
  if (orivon_gl_get (GET_PRECISION, shadertype, precisiontype, 0, NULL, 0, v, 3, NULL, 0) != 3) return;
  range[0] = (GLint) v[0], range[1] = (GLint) v[1], *precision = (GLint) v[2];
}
GL_APICALL void GL_APIENTRY glGetInternalformativ (GLenum target, GLenum internalformat, GLenum pname, GLsizei count, GLint *params) {
  double v[16];
  if (count < 0) { orivon_gl_error (GL_INVALID_VALUE); return; }
  int n = orivon_gl_get (GET_INTERNALFORMAT, target, internalformat, pname, NULL, 0, v, 16, NULL, 0);
  for (int i = 0; i < n && i < count; i++) params[i] = (GLint) v[i];
}
GL_APICALL void GL_APIENTRY glGetQueryiv (GLenum target, GLenum pname, GLint *params) {
  double v;
  if (ONE (GET_QUERY, target, pname, 0)) *params = (GLint) v;
}
GL_APICALL void GL_APIENTRY glGetQueryObjectuiv (GLuint id, GLenum pname, GLuint *params) {
  double v;
  if (ONE (GET_QUERY_OBJECT, id, pname, 0)) *params = (GLuint) v;
}
