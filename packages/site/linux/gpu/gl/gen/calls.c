/* Written by gpu/gl/gen.mjs from gl.xml. Do not edit. */
#include <string.h>
#include "../internal.h"

GL_APICALL void GL_APIENTRY glActiveTexture (GLenum texture) {
  orivon_gl_track_ActiveTexture (texture);
  uint32_t *_w = orivon_gl_record (OP_glActiveTexture, 4);
  if (!_w) return;
  _w[0] = (uint32_t) texture;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glAttachShader (GLuint program, GLuint shader) {
  uint32_t *_w = orivon_gl_record (OP_glAttachShader, 8);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  _w[1] = (uint32_t) shader;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindBuffer (GLenum target, GLuint buffer) {
  orivon_gl_track_BindBuffer (target, buffer);
  uint32_t *_w = orivon_gl_record (OP_glBindBuffer, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) buffer;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindFramebuffer (GLenum target, GLuint framebuffer) {
  orivon_gl_track_BindFramebuffer (target, framebuffer);
  uint32_t *_w = orivon_gl_record (OP_glBindFramebuffer, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) framebuffer;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindRenderbuffer (GLenum target, GLuint renderbuffer) {
  orivon_gl_track_BindRenderbuffer (target, renderbuffer);
  uint32_t *_w = orivon_gl_record (OP_glBindRenderbuffer, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) renderbuffer;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindTexture (GLenum target, GLuint texture) {
  orivon_gl_track_BindTexture (target, texture);
  uint32_t *_w = orivon_gl_record (OP_glBindTexture, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) texture;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBlendColor (GLfloat red, GLfloat green, GLfloat blue, GLfloat alpha) {
  orivon_gl_track_BlendColor (red, green, blue, alpha);
  uint32_t *_w = orivon_gl_record (OP_glBlendColor, 16);
  if (!_w) return;
  memcpy (_w + 0, &red, 4);
  memcpy (_w + 1, &green, 4);
  memcpy (_w + 2, &blue, 4);
  memcpy (_w + 3, &alpha, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBlendEquation (GLenum mode) {
  orivon_gl_track_BlendEquation (mode);
  uint32_t *_w = orivon_gl_record (OP_glBlendEquation, 4);
  if (!_w) return;
  _w[0] = (uint32_t) mode;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBlendEquationSeparate (GLenum modeRGB, GLenum modeAlpha) {
  orivon_gl_track_BlendEquationSeparate (modeRGB, modeAlpha);
  uint32_t *_w = orivon_gl_record (OP_glBlendEquationSeparate, 8);
  if (!_w) return;
  _w[0] = (uint32_t) modeRGB;
  _w[1] = (uint32_t) modeAlpha;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBlendFunc (GLenum sfactor, GLenum dfactor) {
  orivon_gl_track_BlendFunc (sfactor, dfactor);
  uint32_t *_w = orivon_gl_record (OP_glBlendFunc, 8);
  if (!_w) return;
  _w[0] = (uint32_t) sfactor;
  _w[1] = (uint32_t) dfactor;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBlendFuncSeparate (GLenum sfactorRGB, GLenum dfactorRGB, GLenum sfactorAlpha, GLenum dfactorAlpha) {
  orivon_gl_track_BlendFuncSeparate (sfactorRGB, dfactorRGB, sfactorAlpha, dfactorAlpha);
  uint32_t *_w = orivon_gl_record (OP_glBlendFuncSeparate, 16);
  if (!_w) return;
  _w[0] = (uint32_t) sfactorRGB;
  _w[1] = (uint32_t) dfactorRGB;
  _w[2] = (uint32_t) sfactorAlpha;
  _w[3] = (uint32_t) dfactorAlpha;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glClear (GLbitfield mask) {
  uint32_t *_w = orivon_gl_record (OP_glClear, 4);
  if (!_w) return;
  _w[0] = (uint32_t) mask;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glClearColor (GLfloat red, GLfloat green, GLfloat blue, GLfloat alpha) {
  orivon_gl_track_ClearColor (red, green, blue, alpha);
  uint32_t *_w = orivon_gl_record (OP_glClearColor, 16);
  if (!_w) return;
  memcpy (_w + 0, &red, 4);
  memcpy (_w + 1, &green, 4);
  memcpy (_w + 2, &blue, 4);
  memcpy (_w + 3, &alpha, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glClearDepthf (GLfloat d) {
  orivon_gl_track_ClearDepthf (d);
  uint32_t *_w = orivon_gl_record (OP_glClearDepthf, 4);
  if (!_w) return;
  memcpy (_w + 0, &d, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glClearStencil (GLint s) {
  orivon_gl_track_ClearStencil (s);
  uint32_t *_w = orivon_gl_record (OP_glClearStencil, 4);
  if (!_w) return;
  _w[0] = (uint32_t) s;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glColorMask (GLboolean red, GLboolean green, GLboolean blue, GLboolean alpha) {
  orivon_gl_track_ColorMask (red, green, blue, alpha);
  uint32_t *_w = orivon_gl_record (OP_glColorMask, 16);
  if (!_w) return;
  _w[0] = (uint32_t) red;
  _w[1] = (uint32_t) green;
  _w[2] = (uint32_t) blue;
  _w[3] = (uint32_t) alpha;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glCompileShader (GLuint shader) {
  uint32_t *_w = orivon_gl_record (OP_glCompileShader, 4);
  if (!_w) return;
  _w[0] = (uint32_t) shader;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glCopyTexImage2D (GLenum target, GLint level, GLenum internalformat, GLint x, GLint y, GLsizei width, GLsizei height, GLint border) {
  uint32_t *_w = orivon_gl_record (OP_glCopyTexImage2D, 32);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) level;
  _w[2] = (uint32_t) internalformat;
  _w[3] = (uint32_t) x;
  _w[4] = (uint32_t) y;
  _w[5] = (uint32_t) width;
  _w[6] = (uint32_t) height;
  _w[7] = (uint32_t) border;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glCopyTexSubImage2D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLint x, GLint y, GLsizei width, GLsizei height) {
  uint32_t *_w = orivon_gl_record (OP_glCopyTexSubImage2D, 32);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) level;
  _w[2] = (uint32_t) xoffset;
  _w[3] = (uint32_t) yoffset;
  _w[4] = (uint32_t) x;
  _w[5] = (uint32_t) y;
  _w[6] = (uint32_t) width;
  _w[7] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glCullFace (GLenum mode) {
  orivon_gl_track_CullFace (mode);
  uint32_t *_w = orivon_gl_record (OP_glCullFace, 4);
  if (!_w) return;
  _w[0] = (uint32_t) mode;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDeleteProgram (GLuint program) {
  orivon_gl_track_DeleteProgram (program);
  uint32_t *_w = orivon_gl_record (OP_glDeleteProgram, 4);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDeleteShader (GLuint shader) {
  uint32_t *_w = orivon_gl_record (OP_glDeleteShader, 4);
  if (!_w) return;
  _w[0] = (uint32_t) shader;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDepthFunc (GLenum func) {
  orivon_gl_track_DepthFunc (func);
  uint32_t *_w = orivon_gl_record (OP_glDepthFunc, 4);
  if (!_w) return;
  _w[0] = (uint32_t) func;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDepthMask (GLboolean flag) {
  orivon_gl_track_DepthMask (flag);
  uint32_t *_w = orivon_gl_record (OP_glDepthMask, 4);
  if (!_w) return;
  _w[0] = (uint32_t) flag;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDepthRangef (GLfloat n, GLfloat f) {
  orivon_gl_track_DepthRangef (n, f);
  uint32_t *_w = orivon_gl_record (OP_glDepthRangef, 8);
  if (!_w) return;
  memcpy (_w + 0, &n, 4);
  memcpy (_w + 1, &f, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDetachShader (GLuint program, GLuint shader) {
  uint32_t *_w = orivon_gl_record (OP_glDetachShader, 8);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  _w[1] = (uint32_t) shader;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDisable (GLenum cap) {
  orivon_gl_track_Disable (cap);
  uint32_t *_w = orivon_gl_record (OP_glDisable, 4);
  if (!_w) return;
  _w[0] = (uint32_t) cap;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glDisableVertexAttribArray (GLuint index) {
  orivon_gl_track_DisableVertexAttribArray (index);
  uint32_t *_w = orivon_gl_record (OP_glDisableVertexAttribArray, 4);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glEnable (GLenum cap) {
  orivon_gl_track_Enable (cap);
  uint32_t *_w = orivon_gl_record (OP_glEnable, 4);
  if (!_w) return;
  _w[0] = (uint32_t) cap;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glEnableVertexAttribArray (GLuint index) {
  orivon_gl_track_EnableVertexAttribArray (index);
  uint32_t *_w = orivon_gl_record (OP_glEnableVertexAttribArray, 4);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glFlush (void) {
  uint32_t *_w = orivon_gl_record (OP_glFlush, 0);
  if (!_w) return;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glFramebufferRenderbuffer (GLenum target, GLenum attachment, GLenum renderbuffertarget, GLuint renderbuffer) {
  uint32_t *_w = orivon_gl_record (OP_glFramebufferRenderbuffer, 16);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) attachment;
  _w[2] = (uint32_t) renderbuffertarget;
  _w[3] = (uint32_t) renderbuffer;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glFramebufferTexture2D (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level) {
  uint32_t *_w = orivon_gl_record (OP_glFramebufferTexture2D, 20);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) attachment;
  _w[2] = (uint32_t) textarget;
  _w[3] = (uint32_t) texture;
  _w[4] = (uint32_t) level;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glFrontFace (GLenum mode) {
  orivon_gl_track_FrontFace (mode);
  uint32_t *_w = orivon_gl_record (OP_glFrontFace, 4);
  if (!_w) return;
  _w[0] = (uint32_t) mode;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glGenerateMipmap (GLenum target) {
  uint32_t *_w = orivon_gl_record (OP_glGenerateMipmap, 4);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glHint (GLenum target, GLenum mode) {
  uint32_t *_w = orivon_gl_record (OP_glHint, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) mode;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glLineWidth (GLfloat width) {
  orivon_gl_track_LineWidth (width);
  uint32_t *_w = orivon_gl_record (OP_glLineWidth, 4);
  if (!_w) return;
  memcpy (_w + 0, &width, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glLinkProgram (GLuint program) {
  orivon_gl_track_LinkProgram (program);
  uint32_t *_w = orivon_gl_record (OP_glLinkProgram, 4);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glPixelStorei (GLenum pname, GLint param) {
  orivon_gl_track_PixelStorei (pname, param);
  uint32_t *_w = orivon_gl_record (OP_glPixelStorei, 8);
  if (!_w) return;
  _w[0] = (uint32_t) pname;
  _w[1] = (uint32_t) param;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glPolygonOffset (GLfloat factor, GLfloat units) {
  orivon_gl_track_PolygonOffset (factor, units);
  uint32_t *_w = orivon_gl_record (OP_glPolygonOffset, 8);
  if (!_w) return;
  memcpy (_w + 0, &factor, 4);
  memcpy (_w + 1, &units, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glRenderbufferStorage (GLenum target, GLenum internalformat, GLsizei width, GLsizei height) {
  uint32_t *_w = orivon_gl_record (OP_glRenderbufferStorage, 16);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) internalformat;
  _w[2] = (uint32_t) width;
  _w[3] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glSampleCoverage (GLfloat value, GLboolean invert) {
  uint32_t *_w = orivon_gl_record (OP_glSampleCoverage, 8);
  if (!_w) return;
  memcpy (_w + 0, &value, 4);
  _w[1] = (uint32_t) invert;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glScissor (GLint x, GLint y, GLsizei width, GLsizei height) {
  orivon_gl_track_Scissor (x, y, width, height);
  uint32_t *_w = orivon_gl_record (OP_glScissor, 16);
  if (!_w) return;
  _w[0] = (uint32_t) x;
  _w[1] = (uint32_t) y;
  _w[2] = (uint32_t) width;
  _w[3] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glStencilFunc (GLenum func, GLint ref, GLuint mask) {
  orivon_gl_track_StencilFunc (func, ref, mask);
  uint32_t *_w = orivon_gl_record (OP_glStencilFunc, 12);
  if (!_w) return;
  _w[0] = (uint32_t) func;
  _w[1] = (uint32_t) ref;
  _w[2] = (uint32_t) mask;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glStencilFuncSeparate (GLenum face, GLenum func, GLint ref, GLuint mask) {
  orivon_gl_track_StencilFuncSeparate (face, func, ref, mask);
  uint32_t *_w = orivon_gl_record (OP_glStencilFuncSeparate, 16);
  if (!_w) return;
  _w[0] = (uint32_t) face;
  _w[1] = (uint32_t) func;
  _w[2] = (uint32_t) ref;
  _w[3] = (uint32_t) mask;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glStencilMask (GLuint mask) {
  orivon_gl_track_StencilMask (mask);
  uint32_t *_w = orivon_gl_record (OP_glStencilMask, 4);
  if (!_w) return;
  _w[0] = (uint32_t) mask;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glStencilMaskSeparate (GLenum face, GLuint mask) {
  orivon_gl_track_StencilMaskSeparate (face, mask);
  uint32_t *_w = orivon_gl_record (OP_glStencilMaskSeparate, 8);
  if (!_w) return;
  _w[0] = (uint32_t) face;
  _w[1] = (uint32_t) mask;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glStencilOp (GLenum fail, GLenum zfail, GLenum zpass) {
  orivon_gl_track_StencilOp (fail, zfail, zpass);
  uint32_t *_w = orivon_gl_record (OP_glStencilOp, 12);
  if (!_w) return;
  _w[0] = (uint32_t) fail;
  _w[1] = (uint32_t) zfail;
  _w[2] = (uint32_t) zpass;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glStencilOpSeparate (GLenum face, GLenum sfail, GLenum dpfail, GLenum dppass) {
  orivon_gl_track_StencilOpSeparate (face, sfail, dpfail, dppass);
  uint32_t *_w = orivon_gl_record (OP_glStencilOpSeparate, 16);
  if (!_w) return;
  _w[0] = (uint32_t) face;
  _w[1] = (uint32_t) sfail;
  _w[2] = (uint32_t) dpfail;
  _w[3] = (uint32_t) dppass;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glTexParameterf (GLenum target, GLenum pname, GLfloat param) {
  uint32_t *_w = orivon_gl_record (OP_glTexParameterf, 12);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) pname;
  memcpy (_w + 2, &param, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glTexParameteri (GLenum target, GLenum pname, GLint param) {
  uint32_t *_w = orivon_gl_record (OP_glTexParameteri, 12);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) pname;
  _w[2] = (uint32_t) param;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform1f (GLint location, GLfloat v0) {
  uint32_t *_w = orivon_gl_record (OP_glUniform1f, 8);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  memcpy (_w + 1, &v0, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform1i (GLint location, GLint v0) {
  uint32_t *_w = orivon_gl_record (OP_glUniform1i, 8);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform2f (GLint location, GLfloat v0, GLfloat v1) {
  uint32_t *_w = orivon_gl_record (OP_glUniform2f, 12);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  memcpy (_w + 1, &v0, 4);
  memcpy (_w + 2, &v1, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform2i (GLint location, GLint v0, GLint v1) {
  uint32_t *_w = orivon_gl_record (OP_glUniform2i, 12);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  _w[2] = (uint32_t) v1;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform3f (GLint location, GLfloat v0, GLfloat v1, GLfloat v2) {
  uint32_t *_w = orivon_gl_record (OP_glUniform3f, 16);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  memcpy (_w + 1, &v0, 4);
  memcpy (_w + 2, &v1, 4);
  memcpy (_w + 3, &v2, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform3i (GLint location, GLint v0, GLint v1, GLint v2) {
  uint32_t *_w = orivon_gl_record (OP_glUniform3i, 16);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  _w[2] = (uint32_t) v1;
  _w[3] = (uint32_t) v2;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform4f (GLint location, GLfloat v0, GLfloat v1, GLfloat v2, GLfloat v3) {
  uint32_t *_w = orivon_gl_record (OP_glUniform4f, 20);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  memcpy (_w + 1, &v0, 4);
  memcpy (_w + 2, &v1, 4);
  memcpy (_w + 3, &v2, 4);
  memcpy (_w + 4, &v3, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform4i (GLint location, GLint v0, GLint v1, GLint v2, GLint v3) {
  uint32_t *_w = orivon_gl_record (OP_glUniform4i, 20);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  _w[2] = (uint32_t) v1;
  _w[3] = (uint32_t) v2;
  _w[4] = (uint32_t) v3;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUseProgram (GLuint program) {
  orivon_gl_track_UseProgram (program);
  uint32_t *_w = orivon_gl_record (OP_glUseProgram, 4);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glValidateProgram (GLuint program) {
  uint32_t *_w = orivon_gl_record (OP_glValidateProgram, 4);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttrib1f (GLuint index, GLfloat x) {
  uint32_t *_w = orivon_gl_record (OP_glVertexAttrib1f, 8);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  memcpy (_w + 1, &x, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttrib2f (GLuint index, GLfloat x, GLfloat y) {
  uint32_t *_w = orivon_gl_record (OP_glVertexAttrib2f, 12);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  memcpy (_w + 1, &x, 4);
  memcpy (_w + 2, &y, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttrib3f (GLuint index, GLfloat x, GLfloat y, GLfloat z) {
  uint32_t *_w = orivon_gl_record (OP_glVertexAttrib3f, 16);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  memcpy (_w + 1, &x, 4);
  memcpy (_w + 2, &y, 4);
  memcpy (_w + 3, &z, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttrib4f (GLuint index, GLfloat x, GLfloat y, GLfloat z, GLfloat w) {
  uint32_t *_w = orivon_gl_record (OP_glVertexAttrib4f, 20);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  memcpy (_w + 1, &x, 4);
  memcpy (_w + 2, &y, 4);
  memcpy (_w + 3, &z, 4);
  memcpy (_w + 4, &w, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glViewport (GLint x, GLint y, GLsizei width, GLsizei height) {
  orivon_gl_track_Viewport (x, y, width, height);
  uint32_t *_w = orivon_gl_record (OP_glViewport, 16);
  if (!_w) return;
  _w[0] = (uint32_t) x;
  _w[1] = (uint32_t) y;
  _w[2] = (uint32_t) width;
  _w[3] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glReadBuffer (GLenum src) {
  uint32_t *_w = orivon_gl_record (OP_glReadBuffer, 4);
  if (!_w) return;
  _w[0] = (uint32_t) src;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glCopyTexSubImage3D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLint zoffset, GLint x, GLint y, GLsizei width, GLsizei height) {
  uint32_t *_w = orivon_gl_record (OP_glCopyTexSubImage3D, 36);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) level;
  _w[2] = (uint32_t) xoffset;
  _w[3] = (uint32_t) yoffset;
  _w[4] = (uint32_t) zoffset;
  _w[5] = (uint32_t) x;
  _w[6] = (uint32_t) y;
  _w[7] = (uint32_t) width;
  _w[8] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBeginQuery (GLenum target, GLuint id) {
  uint32_t *_w = orivon_gl_record (OP_glBeginQuery, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) id;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glEndQuery (GLenum target) {
  uint32_t *_w = orivon_gl_record (OP_glEndQuery, 4);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBlitFramebuffer (GLint srcX0, GLint srcY0, GLint srcX1, GLint srcY1, GLint dstX0, GLint dstY0, GLint dstX1, GLint dstY1, GLbitfield mask, GLenum filter) {
  uint32_t *_w = orivon_gl_record (OP_glBlitFramebuffer, 40);
  if (!_w) return;
  _w[0] = (uint32_t) srcX0;
  _w[1] = (uint32_t) srcY0;
  _w[2] = (uint32_t) srcX1;
  _w[3] = (uint32_t) srcY1;
  _w[4] = (uint32_t) dstX0;
  _w[5] = (uint32_t) dstY0;
  _w[6] = (uint32_t) dstX1;
  _w[7] = (uint32_t) dstY1;
  _w[8] = (uint32_t) mask;
  _w[9] = (uint32_t) filter;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glRenderbufferStorageMultisample (GLenum target, GLsizei samples, GLenum internalformat, GLsizei width, GLsizei height) {
  uint32_t *_w = orivon_gl_record (OP_glRenderbufferStorageMultisample, 20);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) samples;
  _w[2] = (uint32_t) internalformat;
  _w[3] = (uint32_t) width;
  _w[4] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glFramebufferTextureLayer (GLenum target, GLenum attachment, GLuint texture, GLint level, GLint layer) {
  uint32_t *_w = orivon_gl_record (OP_glFramebufferTextureLayer, 20);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) attachment;
  _w[2] = (uint32_t) texture;
  _w[3] = (uint32_t) level;
  _w[4] = (uint32_t) layer;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindVertexArray (GLuint array) {
  orivon_gl_track_BindVertexArray (array);
  uint32_t *_w = orivon_gl_record (OP_glBindVertexArray, 4);
  if (!_w) return;
  _w[0] = (uint32_t) array;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBeginTransformFeedback (GLenum primitiveMode) {
  uint32_t *_w = orivon_gl_record (OP_glBeginTransformFeedback, 4);
  if (!_w) return;
  _w[0] = (uint32_t) primitiveMode;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glEndTransformFeedback (void) {
  uint32_t *_w = orivon_gl_record (OP_glEndTransformFeedback, 0);
  if (!_w) return;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindBufferRange (GLenum target, GLuint index, GLuint buffer, GLintptr offset, GLsizeiptr size) {
  orivon_gl_track_BindBufferRange (target, index, buffer, offset, size);
  uint32_t *_w = orivon_gl_record (OP_glBindBufferRange, 20);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) index;
  _w[2] = (uint32_t) buffer;
  _w[3] = (uint32_t) offset;
  _w[4] = (uint32_t) size;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindBufferBase (GLenum target, GLuint index, GLuint buffer) {
  orivon_gl_track_BindBufferBase (target, index, buffer);
  uint32_t *_w = orivon_gl_record (OP_glBindBufferBase, 12);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) index;
  _w[2] = (uint32_t) buffer;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttribI4i (GLuint index, GLint x, GLint y, GLint z, GLint w) {
  uint32_t *_w = orivon_gl_record (OP_glVertexAttribI4i, 20);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  _w[1] = (uint32_t) x;
  _w[2] = (uint32_t) y;
  _w[3] = (uint32_t) z;
  _w[4] = (uint32_t) w;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttribI4ui (GLuint index, GLuint x, GLuint y, GLuint z, GLuint w) {
  uint32_t *_w = orivon_gl_record (OP_glVertexAttribI4ui, 20);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  _w[1] = (uint32_t) x;
  _w[2] = (uint32_t) y;
  _w[3] = (uint32_t) z;
  _w[4] = (uint32_t) w;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform1ui (GLint location, GLuint v0) {
  uint32_t *_w = orivon_gl_record (OP_glUniform1ui, 8);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform2ui (GLint location, GLuint v0, GLuint v1) {
  uint32_t *_w = orivon_gl_record (OP_glUniform2ui, 12);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  _w[2] = (uint32_t) v1;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform3ui (GLint location, GLuint v0, GLuint v1, GLuint v2) {
  uint32_t *_w = orivon_gl_record (OP_glUniform3ui, 16);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  _w[2] = (uint32_t) v1;
  _w[3] = (uint32_t) v2;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniform4ui (GLint location, GLuint v0, GLuint v1, GLuint v2, GLuint v3) {
  uint32_t *_w = orivon_gl_record (OP_glUniform4ui, 20);
  if (!_w) return;
  _w[0] = (uint32_t) location;
  _w[1] = (uint32_t) v0;
  _w[2] = (uint32_t) v1;
  _w[3] = (uint32_t) v2;
  _w[4] = (uint32_t) v3;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glClearBufferfi (GLenum buffer, GLint drawbuffer, GLfloat depth, GLint stencil) {
  uint32_t *_w = orivon_gl_record (OP_glClearBufferfi, 16);
  if (!_w) return;
  _w[0] = (uint32_t) buffer;
  _w[1] = (uint32_t) drawbuffer;
  memcpy (_w + 2, &depth, 4);
  _w[3] = (uint32_t) stencil;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glCopyBufferSubData (GLenum readTarget, GLenum writeTarget, GLintptr readOffset, GLintptr writeOffset, GLsizeiptr size) {
  orivon_gl_track_CopyBufferSubData (readTarget, writeTarget, readOffset, writeOffset, size);
  uint32_t *_w = orivon_gl_record (OP_glCopyBufferSubData, 20);
  if (!_w) return;
  _w[0] = (uint32_t) readTarget;
  _w[1] = (uint32_t) writeTarget;
  _w[2] = (uint32_t) readOffset;
  _w[3] = (uint32_t) writeOffset;
  _w[4] = (uint32_t) size;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glUniformBlockBinding (GLuint program, GLuint uniformBlockIndex, GLuint uniformBlockBinding) {
  uint32_t *_w = orivon_gl_record (OP_glUniformBlockBinding, 12);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  _w[1] = (uint32_t) uniformBlockIndex;
  _w[2] = (uint32_t) uniformBlockBinding;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindSampler (GLuint unit, GLuint sampler) {
  orivon_gl_track_BindSampler (unit, sampler);
  uint32_t *_w = orivon_gl_record (OP_glBindSampler, 8);
  if (!_w) return;
  _w[0] = (uint32_t) unit;
  _w[1] = (uint32_t) sampler;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glSamplerParameteri (GLuint sampler, GLenum pname, GLint param) {
  uint32_t *_w = orivon_gl_record (OP_glSamplerParameteri, 12);
  if (!_w) return;
  _w[0] = (uint32_t) sampler;
  _w[1] = (uint32_t) pname;
  _w[2] = (uint32_t) param;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glSamplerParameterf (GLuint sampler, GLenum pname, GLfloat param) {
  uint32_t *_w = orivon_gl_record (OP_glSamplerParameterf, 12);
  if (!_w) return;
  _w[0] = (uint32_t) sampler;
  _w[1] = (uint32_t) pname;
  memcpy (_w + 2, &param, 4);
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glVertexAttribDivisor (GLuint index, GLuint divisor) {
  orivon_gl_track_VertexAttribDivisor (index, divisor);
  uint32_t *_w = orivon_gl_record (OP_glVertexAttribDivisor, 8);
  if (!_w) return;
  _w[0] = (uint32_t) index;
  _w[1] = (uint32_t) divisor;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glBindTransformFeedback (GLenum target, GLuint id) {
  uint32_t *_w = orivon_gl_record (OP_glBindTransformFeedback, 8);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) id;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glPauseTransformFeedback (void) {
  uint32_t *_w = orivon_gl_record (OP_glPauseTransformFeedback, 0);
  if (!_w) return;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glResumeTransformFeedback (void) {
  uint32_t *_w = orivon_gl_record (OP_glResumeTransformFeedback, 0);
  if (!_w) return;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glProgramParameteri (GLuint program, GLenum pname, GLint value) {
  uint32_t *_w = orivon_gl_record (OP_glProgramParameteri, 12);
  if (!_w) return;
  _w[0] = (uint32_t) program;
  _w[1] = (uint32_t) pname;
  _w[2] = (uint32_t) value;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glTexStorage2D (GLenum target, GLsizei levels, GLenum internalformat, GLsizei width, GLsizei height) {
  uint32_t *_w = orivon_gl_record (OP_glTexStorage2D, 20);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) levels;
  _w[2] = (uint32_t) internalformat;
  _w[3] = (uint32_t) width;
  _w[4] = (uint32_t) height;
  orivon_gl_end ();
}
GL_APICALL void GL_APIENTRY glTexStorage3D (GLenum target, GLsizei levels, GLenum internalformat, GLsizei width, GLsizei height, GLsizei depth) {
  uint32_t *_w = orivon_gl_record (OP_glTexStorage3D, 24);
  if (!_w) return;
  _w[0] = (uint32_t) target;
  _w[1] = (uint32_t) levels;
  _w[2] = (uint32_t) internalformat;
  _w[3] = (uint32_t) width;
  _w[4] = (uint32_t) height;
  _w[5] = (uint32_t) depth;
  orivon_gl_end ();
}
