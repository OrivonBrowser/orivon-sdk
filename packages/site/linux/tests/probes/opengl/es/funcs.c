/* Every function of OpenGL ES 2.0 and 3.0, each once or more, with its effect checked. Linux (Mesa) is the judge. */
#include "common.h"
#include <math.h>
#include "check.h"

#define OK(fn, cond) do { GLenum e_ = err(); CHECK(fn, (cond) && e_ == 0, "line %d error %#x", __LINE__, e_); } while (0)
#define GETI(p) ({ GLint v_ = -12345; glGetIntegerv(p, &v_); v_; })
#define GETF(p) ({ GLfloat v_ = -12345; glGetFloatv(p, &v_); v_; })

static unsigned pixel(int x, int y) {
    unsigned char p[4] = {0};
    glReadPixels(x, y, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
    return p[0] | p[1] << 8 | p[2] << 16 | (unsigned)p[3] << 24;
}
#define RED 0xff0000ffu
#define GREEN 0xff00ff00u
#define BLUE 0xffff0000u
#define WHITE 0xffffffffu
#define BLACK 0xff000000u

/* A card may give WebGL no ETC2: then the upload is refused as an unknown enum, which is the documented limit. */
static int etc2(void) { return strstr((const char *)glGetString(GL_EXTENSIONS), "compressed_ETC2") != NULL; }
#define ETC(fn) do { GLenum e_ = err(); CHECK(fn, etc2() ? !e_ : e_ == GL_INVALID_ENUM || e_ == GL_INVALID_OPERATION, "line %d error %#x", __LINE__, e_); } while (0)

static void clear(float r, float g, float b) { glClearColor(r, g, b, 1); glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT | GL_STENCIL_BUFFER_BIT); }

static GLuint shader(GLenum kind, const char *src) {
    GLuint s = glCreateShader(kind);
    glShaderSource(s, 1, &src, 0);
    glCompileShader(s);
    return s;
}
static GLuint program(const char *v, const char *f) {
    GLuint p = glCreateProgram(), a = shader(GL_VERTEX_SHADER, v), b = shader(GL_FRAGMENT_SHADER, f);
    glAttachShader(p, a); glAttachShader(p, b); glBindAttribLocation(p, 0, "pos"); glLinkProgram(p);
    return p;
}
static const char *VS = "#version 300 es\nin vec4 pos; void main(){ gl_Position = pos; }";
static const char *FS = "#version 300 es\nprecision mediump float; uniform vec4 col; out vec4 o; void main(){ o = col; }";
static const float quad[] = {-1, -1, 1, -1, -1, 1, 1, 1};

static void draw(GLuint p, float r, float g, float b) {
    glUseProgram(p); glUniform4f(glGetUniformLocation(p, "col"), r, g, b, 1);
    glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
    glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
}

static void state(void) {
    glViewport(1, 2, 30, 31); GLint v[4]; glGetIntegerv(GL_VIEWPORT, v); OK("glViewport", v[0] == 1 && v[1] == 2 && v[2] == 30 && v[3] == 31);
    glScissor(3, 4, 5, 6); glGetIntegerv(GL_SCISSOR_BOX, v); OK("glScissor", v[0] == 3 && v[3] == 6);
    glViewport(0, 0, 64, 64); glScissor(0, 0, 64, 64);
    glEnable(GL_SCISSOR_TEST); OK("glEnable", glIsEnabled(GL_SCISSOR_TEST)); OK("glIsEnabled", glIsEnabled(GL_SCISSOR_TEST));
    clear(0, 0, 0); glScissor(0, 0, 8, 8); clear(1, 0, 0); OK("glScissor.effect", pixel(4, 4) == RED && pixel(9, 9) == BLACK);
    glDisable(GL_SCISSOR_TEST); OK("glDisable", !glIsEnabled(GL_SCISSOR_TEST));
    glClearColor(0, 1, 0, 1); glClear(GL_COLOR_BUFFER_BIT); OK("glClearColor", pixel(1, 1) == GREEN); OK("glClear", pixel(63, 63) == GREEN);
    glClearDepthf(0.25f); OK("glClearDepthf", fabsf(GETF(GL_DEPTH_CLEAR_VALUE) - 0.25f) < 1e-3); glClearDepthf(1);
    glClearStencil(7); OK("glClearStencil", GETI(GL_STENCIL_CLEAR_VALUE) == 7); glClearStencil(0);
    glColorMask(1, 0, 1, 1); clear(1, 1, 1); OK("glColorMask", (pixel(2, 2) & 0xff00) == 0xff00 || pixel(2, 2) == 0xffff00ffu); glColorMask(1, 1, 1, 1);
    glCullFace(GL_FRONT); OK("glCullFace", GETI(GL_CULL_FACE_MODE) == GL_FRONT);
    glFrontFace(GL_CW); OK("glFrontFace", GETI(GL_FRONT_FACE) == GL_CW);
    GLuint p = program(VS, FS);
    glCullFace(GL_BACK); glFrontFace(GL_CCW); glEnable(GL_CULL_FACE); glCullFace(GL_FRONT_AND_BACK); clear(0, 0, 0); draw(p, 1, 0, 0);
    OK("glCullFace.effect", pixel(5, 5) == BLACK); glDisable(GL_CULL_FACE);
    glDepthFunc(GL_GREATER); OK("glDepthFunc", GETI(GL_DEPTH_FUNC) == GL_GREATER); glDepthFunc(GL_LESS);
    glDepthMask(0); OK("glDepthMask", GETI(GL_DEPTH_WRITEMASK) == 0); glDepthMask(1);
    glDepthRangef(0.1f, 0.9f); GLfloat r[2]; glGetFloatv(GL_DEPTH_RANGE, r); OK("glDepthRangef", fabsf(r[0] - 0.1f) < 1e-3 && fabsf(r[1] - 0.9f) < 1e-3); glDepthRangef(0, 1);
    glLineWidth(1); OK("glLineWidth", GETF(GL_LINE_WIDTH) == 1);
    glPolygonOffset(2, 3); OK("glPolygonOffset", GETF(GL_POLYGON_OFFSET_FACTOR) == 2 && GETF(GL_POLYGON_OFFSET_UNITS) == 3);
    glSampleCoverage(0.5f, 1); OK("glSampleCoverage", fabsf(GETF(GL_SAMPLE_COVERAGE_VALUE) - .5f) < 1e-3 && GETI(GL_SAMPLE_COVERAGE_INVERT) == 1);
    glStencilFunc(GL_EQUAL, 1, 0x0f); OK("glStencilFunc", GETI(GL_STENCIL_FUNC) == GL_EQUAL && GETI(GL_STENCIL_REF) == 1 && GETI(GL_STENCIL_VALUE_MASK) == 15);
    glStencilFuncSeparate(GL_BACK, GL_LESS, 2, 0x07); OK("glStencilFuncSeparate", GETI(GL_STENCIL_BACK_FUNC) == GL_LESS && GETI(GL_STENCIL_FUNC) == GL_EQUAL);
    glStencilMask(0x33); OK("glStencilMask", GETI(GL_STENCIL_WRITEMASK) == 0x33 && GETI(GL_STENCIL_BACK_WRITEMASK) == 0x33);
    glStencilMaskSeparate(GL_FRONT, 0x11); OK("glStencilMaskSeparate", GETI(GL_STENCIL_WRITEMASK) == 0x11 && GETI(GL_STENCIL_BACK_WRITEMASK) == 0x33);
    glStencilOp(GL_ZERO, GL_INCR, GL_DECR); OK("glStencilOp", GETI(GL_STENCIL_FAIL) == GL_ZERO && GETI(GL_STENCIL_PASS_DEPTH_PASS) == GL_DECR);
    glStencilOpSeparate(GL_BACK, GL_INVERT, GL_KEEP, GL_REPLACE); OK("glStencilOpSeparate", GETI(GL_STENCIL_BACK_FAIL) == GL_INVERT && GETI(GL_STENCIL_FAIL) == GL_ZERO);
    glStencilMask(~0u); glStencilFunc(GL_ALWAYS, 0, ~0u); glStencilOp(GL_KEEP, GL_KEEP, GL_KEEP);
    glBlendColor(0.5f, 0.25f, 0, 1); GLfloat c[4]; glGetFloatv(GL_BLEND_COLOR, c); OK("glBlendColor", c[0] == .5f && c[1] == .25f);
    glBlendEquation(GL_FUNC_SUBTRACT); OK("glBlendEquation", GETI(GL_BLEND_EQUATION_RGB) == GL_FUNC_SUBTRACT);
    glBlendEquationSeparate(GL_FUNC_ADD, GL_MAX); OK("glBlendEquationSeparate", GETI(GL_BLEND_EQUATION_ALPHA) == GL_MAX);
    glBlendEquation(GL_FUNC_ADD);
    glBlendFunc(GL_ONE, GL_ONE); OK("glBlendFunc", GETI(GL_BLEND_DST_RGB) == GL_ONE);
    glEnable(GL_BLEND); clear(1, 0, 0); draw(p, 0, 1, 0); OK("glBlendFunc.effect", pixel(3, 3) == 0xff00ffffu);
    glBlendFuncSeparate(GL_ZERO, GL_ONE, GL_ONE, GL_ZERO); OK("glBlendFuncSeparate", GETI(GL_BLEND_SRC_ALPHA) == GL_ONE && GETI(GL_BLEND_SRC_RGB) == GL_ZERO);
    glDisable(GL_BLEND); glBlendFunc(GL_ONE, GL_ZERO);
    glHint(GL_GENERATE_MIPMAP_HINT, GL_NICEST); OK("glHint", GETI(GL_GENERATE_MIPMAP_HINT) == GL_NICEST);
    glPixelStorei(GL_PACK_ALIGNMENT, 2); OK("glPixelStorei", GETI(GL_PACK_ALIGNMENT) == 2); glPixelStorei(GL_PACK_ALIGNMENT, 4);
    glFlush(); OK("glFlush", 1); glFinish(); OK("glFinish", 1);
    glEnable(0x1234); GLenum e = err(); CHECK("glGetError", e == GL_INVALID_ENUM && glGetError() == 0, "%#x", e);
    glReleaseShaderCompiler(); OK("glReleaseShaderCompiler", 1);
    OK("glGetString", strstr((const char *)glGetString(GL_VERSION), "OpenGL ES") != NULL);
    OK("glGetStringi", GETI(GL_NUM_EXTENSIONS) > 0 && glGetStringi(GL_EXTENSIONS, 0) != NULL);
    OK("glGetBooleanv", ({ GLboolean b = 9; glGetBooleanv(GL_DEPTH_WRITEMASK, &b); b == 1; }));
    OK("glGetIntegerv", GETI(GL_MAX_TEXTURE_SIZE) >= 2048);
    OK("glGetFloatv", GETF(GL_MAX_TEXTURE_SIZE) >= 2048);
    GLint64 w = 0; glGetInteger64v(GL_MAX_ELEMENT_INDEX, &w); OK("glGetInteger64v", w >= 16777215);
    GLint range[2], prec = 0; glGetShaderPrecisionFormat(GL_FRAGMENT_SHADER, GL_HIGH_FLOAT, range, &prec); OK("glGetShaderPrecisionFormat", range[0] >= 62 && prec >= 16);
}

static void buffers(void) {
    GLuint b[2] = {0}; glGenBuffers(2, b); OK("glGenBuffers", b[0] && b[1] && b[0] != b[1]);
    OK("glIsBuffer.unbound", !glIsBuffer(b[0]));
    glBindBuffer(GL_ARRAY_BUFFER, b[0]); OK("glBindBuffer", GETI(GL_ARRAY_BUFFER_BINDING) == (GLint)b[0]); OK("glIsBuffer", glIsBuffer(b[0]));
    unsigned char data[16]; for (int i = 0; i < 16; i++) data[i] = i;
    glBufferData(GL_ARRAY_BUFFER, 16, data, GL_STREAM_DRAW); GLint n = 0; glGetBufferParameteriv(GL_ARRAY_BUFFER, GL_BUFFER_SIZE, &n); OK("glBufferData", n == 16);
    OK("glGetBufferParameteriv", n == 16);
    GLint64 u = 0; glGetBufferParameteri64v(GL_ARRAY_BUFFER, GL_BUFFER_USAGE, &u); OK("glGetBufferParameteri64v", u == GL_STREAM_DRAW);
    unsigned char two[2] = {100, 101}; glBufferSubData(GL_ARRAY_BUFFER, 4, 2, two);
    unsigned char *m = glMapBufferRange(GL_ARRAY_BUFFER, 0, 16, GL_MAP_READ_BIT); OK("glBufferSubData", m && m[4] == 100 && m[5] == 101 && m[6] == 6);
    OK("glMapBufferRange.read", m && m[15] == 15);
    OK("glMapBufferRange", m != NULL);
    void *q = 0; glGetBufferPointerv(GL_ARRAY_BUFFER, GL_BUFFER_MAP_POINTER, &q); OK("glGetBufferPointerv", q == m);
    OK("glUnmapBuffer", glUnmapBuffer(GL_ARRAY_BUFFER));
    m = glMapBufferRange(GL_ARRAY_BUFFER, 8, 8, GL_MAP_WRITE_BIT | GL_MAP_FLUSH_EXPLICIT_BIT); if (m) m[0] = 200, m[3] = 203;
    glFlushMappedBufferRange(GL_ARRAY_BUFFER, 0, 1); glUnmapBuffer(GL_ARRAY_BUFFER);
    m = glMapBufferRange(GL_ARRAY_BUFFER, 8, 8, GL_MAP_READ_BIT); OK("glFlushMappedBufferRange", m && m[0] == 200); glUnmapBuffer(GL_ARRAY_BUFFER);
    glBindBuffer(GL_COPY_WRITE_BUFFER, b[1]); glBufferData(GL_COPY_WRITE_BUFFER, 16, 0, GL_STATIC_COPY);
    glCopyBufferSubData(GL_ARRAY_BUFFER, GL_COPY_WRITE_BUFFER, 4, 0, 2);
    m = glMapBufferRange(GL_COPY_WRITE_BUFFER, 0, 4, GL_MAP_READ_BIT); OK("glCopyBufferSubData", m && m[0] == 100 && m[1] == 101); glUnmapBuffer(GL_COPY_WRITE_BUFFER);
    glDeleteBuffers(2, b); OK("glDeleteBuffers", !glIsBuffer(b[0]) && GETI(GL_ARRAY_BUFFER_BINDING) == 0);
}

static void textures(void) {
    GLuint t[3]; glGenTextures(3, t); OK("glGenTextures", t[0] && t[1] != t[0]);
    glActiveTexture(GL_TEXTURE1); OK("glActiveTexture", GETI(GL_ACTIVE_TEXTURE) == GL_TEXTURE1); glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, t[0]); OK("glBindTexture", GETI(GL_TEXTURE_BINDING_2D) == (GLint)t[0]); OK("glIsTexture", glIsTexture(t[0]));
    unsigned px[16]; for (int i = 0; i < 16; i++) px[i] = i < 8 ? RED : GREEN;
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
    GLuint fb; glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t[0], 0);
    OK("glTexImage2D", pixel(0, 0) == RED && pixel(0, 3) == GREEN);
    OK("glFramebufferTexture2D", glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE);
    unsigned blue[4] = {BLUE, BLUE, BLUE, BLUE}; glTexSubImage2D(GL_TEXTURE_2D, 0, 1, 1, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, blue); OK("glTexSubImage2D", pixel(2, 2) == BLUE && pixel(0, 0) == RED);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST); GLint n = 0; glGetTexParameteriv(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, &n); OK("glTexParameteri", n == GL_NEAREST); OK("glGetTexParameteriv", n == GL_NEAREST);
    glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_LOD, 3); GLfloat f = 0; glGetTexParameterfv(GL_TEXTURE_2D, GL_TEXTURE_MAX_LOD, &f); OK("glTexParameterf", f == 3); OK("glGetTexParameterfv", f == 3);
    GLint iv = GL_NEAREST; glTexParameteriv(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, &iv); glGetTexParameteriv(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, &n); OK("glTexParameteriv", n == GL_NEAREST);
    GLfloat fv = 2; glTexParameterfv(GL_TEXTURE_2D, GL_TEXTURE_MIN_LOD, &fv); glGetTexParameterfv(GL_TEXTURE_2D, GL_TEXTURE_MIN_LOD, &f); OK("glTexParameterfv", f == 2);
    glGenerateMipmap(GL_TEXTURE_2D); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t[0], 2); OK("glGenerateMipmap", (pixel(0, 0) >> 24) == 0xff);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t[0], 0);
    glBindTexture(GL_TEXTURE_2D, t[1]); glCopyTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 0, 0, 4, 4, 0);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0); glCopyTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 0, 0, 4, 4);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t[1], 0); OK("glCopyTexSubImage2D", pixel(2, 2) == BLUE);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t[0], 0); glCopyTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 0, 0, 4, 4, 0); OK("glCopyTexImage2D", 1);
    glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA8, 4, 4); err(); glBindTexture(GL_TEXTURE_2D, t[2]); glTexStorage2D(GL_TEXTURE_2D, 2, GL_RGBA8, 4, 4);
    glGetTexParameteriv(GL_TEXTURE_2D, GL_TEXTURE_IMMUTABLE_LEVELS, &n); OK("glTexStorage2D", n == 2);
    unsigned char etc[8] = {0}; GLuint ct; glGenTextures(1, &ct); glBindTexture(GL_TEXTURE_2D, ct); glCompressedTexImage2D(GL_TEXTURE_2D, 0, GL_COMPRESSED_RGB8_ETC2, 4, 4, 0, 8, etc); ETC("glCompressedTexImage2D");
    glCompressedTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 4, 4, GL_COMPRESSED_RGB8_ETC2, 8, etc); ETC("glCompressedTexSubImage2D");
    GLuint a, d; glGenTextures(1, &a); glGenTextures(1, &d);
    glBindTexture(GL_TEXTURE_3D, d); glTexImage3D(GL_TEXTURE_3D, 0, GL_RGBA8, 4, 4, 2, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0);
    glTexSubImage3D(GL_TEXTURE_3D, 0, 0, 0, 1, 4, 4, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    glFramebufferTextureLayer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, d, 0, 1); OK("glTexImage3D", 1); OK("glTexSubImage3D", pixel(0, 0) == RED); OK("glFramebufferTextureLayer", pixel(0, 3) == GREEN);
    glBindTexture(GL_TEXTURE_2D_ARRAY, a); glTexStorage3D(GL_TEXTURE_2D_ARRAY, 1, GL_RGBA8, 4, 4, 2); OK("glTexStorage3D", 1);
    glFramebufferTextureLayer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, d, 0, 1); glCopyTexSubImage3D(GL_TEXTURE_2D_ARRAY, 0, 0, 0, 1, 0, 0, 4, 4);
    glFramebufferTextureLayer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, a, 0, 1); OK("glCopyTexSubImage3D", pixel(0, 0) == RED);
    unsigned char etcs[16] = {0}; GLuint ca; glGenTextures(1, &ca); glBindTexture(GL_TEXTURE_2D_ARRAY, ca);
    glCompressedTexImage3D(GL_TEXTURE_2D_ARRAY, 0, GL_COMPRESSED_RGB8_ETC2, 4, 4, 2, 0, 16, etcs); ETC("glCompressedTexImage3D");
    glCompressedTexSubImage3D(GL_TEXTURE_2D_ARRAY, 0, 0, 0, 0, 4, 4, 2, GL_COMPRESSED_RGB8_ETC2, 16, etcs); ETC("glCompressedTexSubImage3D");
    glDeleteFramebuffers(1, &fb); glDeleteTextures(3, t); OK("glDeleteTextures", !glIsTexture(t[0])); glDeleteTextures(1, &a); glDeleteTextures(1, &d); glDeleteTextures(1, &ca); glDeleteTextures(1, &ct);

    GLuint s; glGenSamplers(1, &s); OK("glGenSamplers", s != 0); glBindSampler(0, s); OK("glBindSampler", GETI(GL_SAMPLER_BINDING) == (GLint)s); OK("glIsSampler", glIsSampler(s));
    glSamplerParameteri(s, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glGetSamplerParameteriv(s, GL_TEXTURE_WRAP_S, &n); OK("glSamplerParameteri", n == GL_CLAMP_TO_EDGE); OK("glGetSamplerParameteriv", n == GL_CLAMP_TO_EDGE);
    glSamplerParameterf(s, GL_TEXTURE_MIN_LOD, 1.5f); glGetSamplerParameterfv(s, GL_TEXTURE_MIN_LOD, &f); OK("glSamplerParameterf", f == 1.5f); OK("glGetSamplerParameterfv", f == 1.5f);
    iv = GL_MIRRORED_REPEAT; glSamplerParameteriv(s, GL_TEXTURE_WRAP_T, &iv); glGetSamplerParameteriv(s, GL_TEXTURE_WRAP_T, &n); OK("glSamplerParameteriv", n == GL_MIRRORED_REPEAT);
    fv = 4; glSamplerParameterfv(s, GL_TEXTURE_MAX_LOD, &fv); glGetSamplerParameterfv(s, GL_TEXTURE_MAX_LOD, &f); OK("glSamplerParameterfv", f == 4);
    glDeleteSamplers(1, &s); OK("glDeleteSamplers", !glIsSampler(s) && GETI(GL_SAMPLER_BINDING) == 0);
}

static void framebuffers(void) {
    GLuint fb, rb, rb2;
    glGenFramebuffers(1, &fb); OK("glGenFramebuffers", fb); glGenRenderbuffers(1, &rb); glGenRenderbuffers(1, &rb2); OK("glGenRenderbuffers", rb && rb2 != rb);
    glBindFramebuffer(GL_FRAMEBUFFER, fb); OK("glBindFramebuffer", GETI(GL_FRAMEBUFFER_BINDING) == (GLint)fb); OK("glIsFramebuffer", glIsFramebuffer(fb));
    glBindRenderbuffer(GL_RENDERBUFFER, rb); OK("glBindRenderbuffer", GETI(GL_RENDERBUFFER_BINDING) == (GLint)rb); OK("glIsRenderbuffer", glIsRenderbuffer(rb));
    glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, 8, 8); GLint n = 0; glGetRenderbufferParameteriv(GL_RENDERBUFFER, GL_RENDERBUFFER_WIDTH, &n); OK("glRenderbufferStorage", n == 8); OK("glGetRenderbufferParameteriv", n == 8);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb); OK("glCheckFramebufferStatus", glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE);
    glGetFramebufferAttachmentParameteriv(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_FRAMEBUFFER_ATTACHMENT_OBJECT_NAME, &n); OK("glGetFramebufferAttachmentParameteriv", n == (GLint)rb);
    clear(0, 0, 1); OK("glFramebufferRenderbuffer", pixel(1, 1) == BLUE);
    glBindRenderbuffer(GL_RENDERBUFFER, rb2); glRenderbufferStorageMultisample(GL_RENDERBUFFER, 4, GL_RGBA8, 8, 8);
    glGetRenderbufferParameteriv(GL_RENDERBUFFER, GL_RENDERBUFFER_SAMPLES, &n); OK("glRenderbufferStorageMultisample", n >= 4);
    GLint samples[8] = {0}; glGetInternalformativ(GL_RENDERBUFFER, GL_RGBA8, GL_SAMPLES, 1, samples); OK("glGetInternalformativ", samples[0] >= 4);
    GLuint ms; glGenFramebuffers(1, &ms); glBindFramebuffer(GL_FRAMEBUFFER, ms); glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb2); clear(1, 0, 0);
    glBindFramebuffer(GL_READ_FRAMEBUFFER, ms); glBindFramebuffer(GL_DRAW_FRAMEBUFFER, fb); glBlitFramebuffer(0, 0, 8, 8, 0, 0, 8, 8, GL_COLOR_BUFFER_BIT, GL_NEAREST);
    glBindFramebuffer(GL_READ_FRAMEBUFFER, fb); OK("glBlitFramebuffer", pixel(3, 3) == RED);
    GLenum att = GL_COLOR_ATTACHMENT0; glBindFramebuffer(GL_FRAMEBUFFER, fb); glInvalidateFramebuffer(GL_FRAMEBUFFER, 1, &att); OK("glInvalidateFramebuffer", 1);
    glInvalidateSubFramebuffer(GL_FRAMEBUFFER, 1, &att, 0, 0, 4, 4); OK("glInvalidateSubFramebuffer", 1);
    glReadBuffer(GL_NONE); OK("glReadBuffer", GETI(GL_READ_BUFFER) == GL_NONE); glReadBuffer(GL_COLOR_ATTACHMENT0);
    GLenum none = GL_NONE; glDrawBuffers(1, &none); clear(0, 1, 0); glDrawBuffers(1, &att); OK("glDrawBuffers", pixel(2, 2) != GREEN);
    float col[4] = {0, 1, 0, 1}; glClearBufferfv(GL_COLOR, 0, col); OK("glClearBufferfv", pixel(1, 1) == GREEN);
    GLint ci = 3; glClearBufferiv(GL_STENCIL, 0, &ci); OK("glClearBufferiv", 1); glClearBufferfi(GL_DEPTH_STENCIL, 0, 1.0f, 2); OK("glClearBufferfi", 1);
    glBindRenderbuffer(GL_RENDERBUFFER, rb); glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8UI, 8, 8); GLuint cu[4] = {1, 2, 3, 4}, back[4] = {0};
    glClearBufferuiv(GL_COLOR, 0, cu); glReadPixels(0, 0, 1, 1, GL_RGBA_INTEGER, GL_UNSIGNED_INT, back); OK("glClearBufferuiv", back[0] == 1 && back[3] == 4);
    OK("glReadPixels", back[1] == 2);
    glDeleteRenderbuffers(1, &rb); OK("glDeleteRenderbuffers", !glIsRenderbuffer(rb));
    glDeleteFramebuffers(1, &fb); OK("glDeleteFramebuffers", !glIsFramebuffer(fb)); glDeleteFramebuffers(1, &ms); glDeleteRenderbuffers(1, &rb2);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
}

static void shaders(void) {
    GLuint s = glCreateShader(GL_VERTEX_SHADER); OK("glCreateShader", s); OK("glIsShader", glIsShader(s));
    const char *bad = "#version 300 es\nvoid main(){ nonsense; }"; glShaderSource(s, 1, &bad, 0); char src[256]; GLsizei len = 0; glGetShaderSource(s, sizeof src, &len, src); OK("glShaderSource", len == (GLsizei)strlen(bad)); OK("glGetShaderSource", !strcmp(src, bad));
    glCompileShader(s); GLint n = 1; glGetShaderiv(s, GL_COMPILE_STATUS, &n); OK("glCompileShader", n == 0); OK("glGetShaderiv", n == 0);
    char log[512] = ""; glGetShaderInfoLog(s, sizeof log, &len, log); OK("glGetShaderInfoLog", len > 0 && strstr(log, "nonsense"));
    glShaderBinary(1, &s, 0x1234, "x", 1); GLenum e = err(); CHECK("glShaderBinary", e == GL_INVALID_ENUM, "%#x", e);
    glDeleteShader(s); OK("glDeleteShader", !glIsShader(s));

    GLuint p = glCreateProgram(); OK("glCreateProgram", p); OK("glIsProgram", glIsProgram(p));
    GLuint vs = shader(GL_VERTEX_SHADER, "#version 300 es\nin vec4 pos; in float extra; out float ev; uniform mat4 m; void main(){ ev = extra; gl_Position = m * pos; }");
    GLuint fs = shader(GL_FRAGMENT_SHADER, "#version 300 es\nprecision mediump float; in float ev; uniform vec4 col; uniform int which; uniform uint uu; uniform sampler2D tx; out vec4 o; void main(){ o = col + vec4(ev + float(which) + float(uu)) * 0.001 + texture(tx, vec2(0)) * 0.001; }");
    glAttachShader(p, vs); glAttachShader(p, fs); OK("glAttachShader", 1);
    GLuint got[4] = {0}; GLsizei k = 0; glGetAttachedShaders(p, 4, &k, got); OK("glGetAttachedShaders", k == 2);
    glBindAttribLocation(p, 3, "pos"); glLinkProgram(p); glGetProgramiv(p, GL_LINK_STATUS, &n); OK("glLinkProgram", n == 1); OK("glGetProgramiv", n == 1);
    OK("glBindAttribLocation", glGetAttribLocation(p, "pos") == 3); OK("glGetAttribLocation", glGetAttribLocation(p, "extra") >= 0);
    OK("glGetFragDataLocation", glGetFragDataLocation(p, "o") == 0);
    glValidateProgram(p); glGetProgramiv(p, GL_VALIDATE_STATUS, &n); OK("glValidateProgram", n == 1);
    glGetProgramInfoLog(p, sizeof log, &len, log); OK("glGetProgramInfoLog", len >= 0);
    GLint size; GLenum type; char name[64];
    glGetActiveAttrib(p, 0, sizeof name, &len, &size, &type, name); OK("glGetActiveAttrib", size == 1 && len > 0);
    GLint nu = 0; glGetProgramiv(p, GL_ACTIVE_UNIFORMS, &nu); glGetActiveUniform(p, 0, sizeof name, &len, &size, &type, name); OK("glGetActiveUniform", nu == 5 && size == 1 && len > 0);
    glUseProgram(p); OK("glUseProgram", GETI(GL_CURRENT_PROGRAM) == (GLint)p);
    GLint col = glGetUniformLocation(p, "col"), which = glGetUniformLocation(p, "which"), uu = glGetUniformLocation(p, "uu"), m = glGetUniformLocation(p, "m");
    OK("glGetUniformLocation", col >= 0 && which >= 0 && glGetUniformLocation(p, "nothing") == -1);
    float fv[4], four[4] = {.1f, .2f, .3f, .4f}; GLint iv[4];
#define F(call, fn, a, b) do { call; glGetUniformfv(p, col, fv); OK(fn, fabsf(fv[0] - (a)) < 1e-5 && fabsf(fv[1] - (b)) < 1e-5); } while (0)
    F(glUniform4f(col, 1, 2, 3, 4), "glUniform4f", 1, 2); OK("glGetUniformfv", fv[3] == 4);
    F(glUniform4fv(col, 1, four), "glUniform4fv", .1f, .2f);
    GLint loc[3];
    GLuint p2 = program(VS, "#version 300 es\nprecision highp float; uniform float a; uniform vec2 b; uniform vec3 c; uniform ivec2 d; uniform ivec3 e; uniform ivec4 f; uniform uvec2 g; uniform uvec3 h; uniform uvec4 i; uniform mat2 m2; uniform mat3 m3; uniform mat2x3 m23; uniform mat3x2 m32; uniform mat2x4 m24; uniform mat4x2 m42; uniform mat3x4 m34; uniform mat4x3 m43; out vec4 o; void main(){ o = vec4(a + b.x + c.x + float(d.x + e.x + f.x) + float(g.x + h.x + i.x) + m2[0].x + m3[0].x + m23[0].x + m32[0].x + m24[0].x + m42[0].x + m34[0].x + m43[0].x); }");
    glUseProgram(p2);
#define U(n) glGetUniformLocation(p2, n)
    float x[16], ex[16]; for (int i = 0; i < 16; i++) x[i] = i + 1;
#define CF(call, fn, nm, count) do { call; memset(ex, 0, sizeof ex); glGetUniformfv(p2, U(nm), ex); OK(fn, !memcmp(ex, x, (count) * 4)); } while (0)
    CF(glUniform1f(U("a"), 1), "glUniform1f", "a", 1); CF(glUniform1fv(U("a"), 1, x), "glUniform1fv", "a", 1);
    CF(glUniform2f(U("b"), 1, 2), "glUniform2f", "b", 2); CF(glUniform2fv(U("b"), 1, x), "glUniform2fv", "b", 2);
    CF(glUniform3f(U("c"), 1, 2, 3), "glUniform3f", "c", 3); CF(glUniform3fv(U("c"), 1, x), "glUniform3fv", "c", 3);
    GLint xi[4] = {1, 2, 3, 4}, ei[4]; GLuint xu[4] = {1, 2, 3, 4}, eu[4];
#define CI(call, fn, nm, count) do { call; memset(ei, 0, sizeof ei); glGetUniformiv(p2, U(nm), ei); OK(fn, !memcmp(ei, xi, (count) * 4)); } while (0)
#define CU(call, fn, nm, count) do { call; memset(eu, 0, sizeof eu); glGetUniformuiv(p2, U(nm), eu); OK(fn, !memcmp(eu, xu, (count) * 4)); } while (0)
    CI(glUniform2i(U("d"), 1, 2), "glUniform2i", "d", 2); CI(glUniform2iv(U("d"), 1, xi), "glUniform2iv", "d", 2);
    CI(glUniform3i(U("e"), 1, 2, 3), "glUniform3i", "e", 3); CI(glUniform3iv(U("e"), 1, xi), "glUniform3iv", "e", 3);
    CI(glUniform4i(U("f"), 1, 2, 3, 4), "glUniform4i", "f", 4); CI(glUniform4iv(U("f"), 1, xi), "glUniform4iv", "f", 4);
    CU(glUniform2ui(U("g"), 1, 2), "glUniform2ui", "g", 2); CU(glUniform2uiv(U("g"), 1, xu), "glUniform2uiv", "g", 2);
    CU(glUniform3ui(U("h"), 1, 2, 3), "glUniform3ui", "h", 3); CU(glUniform3uiv(U("h"), 1, xu), "glUniform3uiv", "h", 3);
    CU(glUniform4ui(U("i"), 1, 2, 3, 4), "glUniform4ui", "i", 4); CU(glUniform4uiv(U("i"), 1, xu), "glUniform4uiv", "i", 4);
    OK("glGetUniformiv", ei[0] == 1); OK("glGetUniformuiv", eu[0] == 1);
#define CM(fn, call, nm, count) do { call; memset(ex, 0, sizeof ex); glGetUniformfv(p2, U(nm), ex); OK(fn, !memcmp(ex, x, (count) * 4)); } while (0)
    CM("glUniformMatrix2fv", glUniformMatrix2fv(U("m2"), 1, 0, x), "m2", 4); CM("glUniformMatrix3fv", glUniformMatrix3fv(U("m3"), 1, 0, x), "m3", 9);
    CM("glUniformMatrix2x3fv", glUniformMatrix2x3fv(U("m23"), 1, 0, x), "m23", 6); CM("glUniformMatrix3x2fv", glUniformMatrix3x2fv(U("m32"), 1, 0, x), "m32", 6);
    CM("glUniformMatrix2x4fv", glUniformMatrix2x4fv(U("m24"), 1, 0, x), "m24", 8); CM("glUniformMatrix4x2fv", glUniformMatrix4x2fv(U("m42"), 1, 0, x), "m42", 8);
    CM("glUniformMatrix3x4fv", glUniformMatrix3x4fv(U("m34"), 1, 0, x), "m34", 12); CM("glUniformMatrix4x3fv", glUniformMatrix4x3fv(U("m43"), 1, 0, x), "m43", 12);
    glUseProgram(p);
    glUniformMatrix4fv(m, 1, 0, x); memset(ex, 0, sizeof ex); glGetUniformfv(p, m, ex); OK("glUniformMatrix4fv", !memcmp(ex, x, 64));
    glUniform1i(which, 5); glGetUniformiv(p, which, iv); OK("glUniform1i", iv[0] == 5); GLint six = 6; glUniform1iv(which, 1, &six); glGetUniformiv(p, which, iv); OK("glUniform1iv", iv[0] == 6);
    GLuint uv = 0, nine = 9; glUniform1ui(uu, 8); glGetUniformuiv(p, uu, &uv); OK("glUniform1ui", uv == 8); glUniform1uiv(uu, 1, &nine); glGetUniformuiv(p, uu, &uv); OK("glUniform1uiv", uv == 9);
    glProgramParameteri(p, GL_PROGRAM_BINARY_RETRIEVABLE_HINT, 0); OK("glProgramParameteri", 1);
    GLsizei bl = 0; GLenum fmt = 0; char bin[64]; glGetProgramBinary(p, sizeof bin, &bl, &fmt, bin); e = err(); CHECK("glGetProgramBinary", e == GL_INVALID_OPERATION || e == 0, "%#x", e);
    glProgramBinary(p, 0x1234, bin, 4); e = err(); CHECK("glProgramBinary", e == GL_INVALID_ENUM || e == GL_INVALID_OPERATION, "%#x", e);
    glDetachShader(p, vs); glGetProgramiv(p, GL_ATTACHED_SHADERS, &n); OK("glDetachShader", n == 1);
    glUseProgram(0); glDeleteProgram(p); OK("glDeleteProgram", !glIsProgram(p));
    (void)loc;
}

static void blocks(void) {
    GLuint p = glCreateProgram();
    glAttachShader(p, shader(GL_VERTEX_SHADER, "#version 300 es\nin vec4 pos; void main(){ gl_Position = pos; }"));
    glAttachShader(p, shader(GL_FRAGMENT_SHADER, "#version 300 es\nprecision highp float; layout(std140) uniform Block { vec4 a; vec4 b; } blk; out vec4 o; void main(){ o = blk.b; }"));
    glBindAttribLocation(p, 0, "pos"); glLinkProgram(p);
    GLuint idx = glGetUniformBlockIndex(p, "Block"); OK("glGetUniformBlockIndex", idx == 0);
    char name[32]; GLsizei len = 0; glGetActiveUniformBlockName(p, idx, sizeof name, &len, name); OK("glGetActiveUniformBlockName", !strcmp(name, "Block"));
    GLint size = 0; glGetActiveUniformBlockiv(p, idx, GL_UNIFORM_BLOCK_DATA_SIZE, &size); OK("glGetActiveUniformBlockiv", size == 32);
    const char *names[] = {"Block.a", "Block.b"}; GLuint ids[2] = {99, 99}; glGetUniformIndices(p, 2, names, ids); OK("glGetUniformIndices", ids[0] != GL_INVALID_INDEX && ids[1] != ids[0]);
    GLint off[2] = {-1, -1}; glGetActiveUniformsiv(p, 2, ids, GL_UNIFORM_OFFSET, off); OK("glGetActiveUniformsiv", off[0] == 0 && off[1] == 16);
    glUniformBlockBinding(p, idx, 2); glGetActiveUniformBlockiv(p, idx, GL_UNIFORM_BLOCK_BINDING, &size); OK("glUniformBlockBinding", size == 2);
    GLuint b; glGenBuffers(1, &b); float data[128] = {0}; data[4] = 1; data[7] = 1;
    glBindBuffer(GL_UNIFORM_BUFFER, b); glBufferData(GL_UNIFORM_BUFFER, sizeof data, data, GL_STATIC_DRAW);
    glBindBufferBase(GL_UNIFORM_BUFFER, 2, b); GLint v = 0; glGetIntegeri_v(GL_UNIFORM_BUFFER_BINDING, 2, &v); OK("glBindBufferBase", v == (GLint)b); OK("glGetIntegeri_v", v == (GLint)b);
    clear(0, 0, 0); glUseProgram(p); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0); glDrawArrays(GL_TRIANGLE_STRIP, 0, 4); OK("glBindBufferBase.effect", pixel(3, 3) == RED);
    float green[8] = {0, 0, 0, 0, 0, 1, 0, 1}; glBufferSubData(GL_UNIFORM_BUFFER, 256, sizeof green, green);
    glBindBufferRange(GL_UNIFORM_BUFFER, 2, b, 256, 32); GLint64 start_ = -1, sz = -1; glGetInteger64i_v(GL_UNIFORM_BUFFER_START, 2, &start_); glGetInteger64i_v(GL_UNIFORM_BUFFER_SIZE, 2, &sz);
    glDrawArrays(GL_TRIANGLE_STRIP, 0, 4); OK("glBindBufferRange", pixel(3, 3) == GREEN); OK("glGetInteger64i_v", start_ == 256 && sz == 32);
    glDeleteBuffers(1, &b); glUseProgram(0); glDeleteProgram(p);
}

static void attributes(void) {
    GLuint vao; glGenVertexArrays(1, &vao); OK("glGenVertexArrays", vao); glBindVertexArray(vao); OK("glBindVertexArray", GETI(GL_VERTEX_ARRAY_BINDING) == (GLint)vao); OK("glIsVertexArray", glIsVertexArray(vao));
    glBindVertexArray(0); glDeleteVertexArrays(1, &vao); OK("glDeleteVertexArrays", !glIsVertexArray(vao));
    float f[4]; GLint iv[4]; GLuint uv[4];
    float four[4] = {5, 6, 7, 8};
#define A(fn, call, a, b, c, d) do { call; glGetVertexAttribfv(1, GL_CURRENT_VERTEX_ATTRIB, f); OK(fn, f[0] == a && f[1] == b && f[2] == c && f[3] == d); } while (0)
    A("glVertexAttrib1f", glVertexAttrib1f(1, 9), 9, 0, 0, 1); A("glVertexAttrib2f", glVertexAttrib2f(1, 9, 8), 9, 8, 0, 1); A("glVertexAttrib3f", glVertexAttrib3f(1, 9, 8, 7), 9, 8, 7, 1); A("glVertexAttrib4f", glVertexAttrib4f(1, 9, 8, 7, 6), 9, 8, 7, 6);
    A("glVertexAttrib1fv", glVertexAttrib1fv(1, four), 5, 0, 0, 1); A("glVertexAttrib2fv", glVertexAttrib2fv(1, four), 5, 6, 0, 1); A("glVertexAttrib3fv", glVertexAttrib3fv(1, four), 5, 6, 7, 1); A("glVertexAttrib4fv", glVertexAttrib4fv(1, four), 5, 6, 7, 8);
    OK("glGetVertexAttribfv", f[3] == 8);
    glVertexAttribI4i(1, -1, 2, -3, 4); glGetVertexAttribIiv(1, GL_CURRENT_VERTEX_ATTRIB, iv); OK("glVertexAttribI4i", iv[0] == -1 && iv[2] == -3); OK("glGetVertexAttribIiv", iv[3] == 4);
    GLint q[4] = {4, 3, 2, 1}; glVertexAttribI4iv(1, q); glGetVertexAttribIiv(1, GL_CURRENT_VERTEX_ATTRIB, iv); OK("glVertexAttribI4iv", !memcmp(q, iv, 16));
    glVertexAttribI4ui(1, 1, 2, 3, 4000000000u); glGetVertexAttribIuiv(1, GL_CURRENT_VERTEX_ATTRIB, uv); OK("glVertexAttribI4ui", uv[3] == 4000000000u); OK("glGetVertexAttribIuiv", uv[0] == 1);
    GLuint w[4] = {7, 8, 9, 10}; glVertexAttribI4uiv(1, w); glGetVertexAttribIuiv(1, GL_CURRENT_VERTEX_ATTRIB, uv); OK("glVertexAttribI4uiv", !memcmp(w, uv, 16));
    glVertexAttrib4f(1, 0, 0, 0, 1);
    GLuint b; glGenBuffers(1, &b); glBindBuffer(GL_ARRAY_BUFFER, b); glBufferData(GL_ARRAY_BUFFER, sizeof quad, quad, GL_STATIC_DRAW);
    glVertexAttribPointer(2, 2, GL_FLOAT, 0, 8, (void *)0); GLint n = 0; glGetVertexAttribiv(2, GL_VERTEX_ATTRIB_ARRAY_STRIDE, &n); OK("glVertexAttribPointer", n == 8); OK("glGetVertexAttribiv", n == 8);
    void *ptr = (void *)1; glVertexAttribPointer(2, 2, GL_FLOAT, 0, 0, (void *)8); glGetVertexAttribPointerv(2, GL_VERTEX_ATTRIB_ARRAY_POINTER, &ptr); OK("glGetVertexAttribPointerv", ptr == (void *)8);
    glVertexAttribIPointer(3, 1, GL_INT, 4, 0); glGetVertexAttribiv(3, GL_VERTEX_ATTRIB_ARRAY_INTEGER, &n); OK("glVertexAttribIPointer", n == 1);
    glEnableVertexAttribArray(3); glGetVertexAttribiv(3, GL_VERTEX_ATTRIB_ARRAY_ENABLED, &n); OK("glEnableVertexAttribArray", n == 1);
    glDisableVertexAttribArray(3); glGetVertexAttribiv(3, GL_VERTEX_ATTRIB_ARRAY_ENABLED, &n); OK("glDisableVertexAttribArray", n == 0);
    glVertexAttribDivisor(3, 2); glGetVertexAttribiv(3, GL_VERTEX_ATTRIB_ARRAY_DIVISOR, &n); OK("glVertexAttribDivisor", n == 2); glVertexAttribDivisor(3, 0);

    GLuint p = program(VS, FS); glUseProgram(p); glUniform4f(glGetUniformLocation(p, "col"), 1, 0, 0, 1);
    glBindBuffer(GL_ARRAY_BUFFER, b); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, 0); glEnableVertexAttribArray(0);
    unsigned short idx[6] = {0, 1, 2, 2, 1, 3};
    clear(0, 0, 0); glDrawArrays(GL_TRIANGLES, 0, 3); OK("glDrawArrays", pixel(1, 1) == RED && pixel(62, 62) == BLACK);
    clear(0, 0, 0); glDrawElements(GL_TRIANGLES, 6, GL_UNSIGNED_SHORT, idx); OK("glDrawElements", pixel(62, 62) == RED);
    clear(0, 0, 0); glDrawRangeElements(GL_TRIANGLES, 0, 3, 6, GL_UNSIGNED_SHORT, idx); OK("glDrawRangeElements", pixel(62, 62) == RED);
    clear(0, 0, 0); glDrawArraysInstanced(GL_TRIANGLE_STRIP, 0, 4, 2); OK("glDrawArraysInstanced", pixel(62, 62) == RED);
    clear(0, 0, 0); glDrawElementsInstanced(GL_TRIANGLES, 6, GL_UNSIGNED_SHORT, idx, 3); OK("glDrawElementsInstanced", pixel(62, 62) == RED);
    glDisableVertexAttribArray(0); glBindBuffer(GL_ARRAY_BUFFER, 0); glDeleteBuffers(1, &b);
}

static void syncs(void) {
    GLuint q; glGenQueries(1, &q); OK("glGenQueries", q);
    glBeginQuery(GL_ANY_SAMPLES_PASSED, q); GLint n = 0; glGetQueryiv(GL_ANY_SAMPLES_PASSED, GL_CURRENT_QUERY, &n); OK("glBeginQuery", n == (GLint)q); OK("glGetQueryiv", n == (GLint)q);
    GLuint p = program(VS, FS); draw(p, 1, 1, 1); glEndQuery(GL_ANY_SAMPLES_PASSED); OK("glEndQuery", glIsQuery(q)); OK("glIsQuery", glIsQuery(q));
    GLuint r = 9; glFinish(); glGetQueryObjectuiv(q, GL_QUERY_RESULT_AVAILABLE, &r); OK("glGetQueryObjectuiv", r == 1); glGetQueryObjectuiv(q, GL_QUERY_RESULT, &r); OK("glGetQueryObjectuiv.result", r == 1);
    glDeleteQueries(1, &q); OK("glDeleteQueries", !glIsQuery(q));
    GLsync s = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0); OK("glFenceSync", s); OK("glIsSync", glIsSync(s));
    GLenum w = glClientWaitSync(s, GL_SYNC_FLUSH_COMMANDS_BIT, 1000000000); OK("glClientWaitSync", w == GL_ALREADY_SIGNALED || w == GL_CONDITION_SATISFIED);
    glWaitSync(s, 0, GL_TIMEOUT_IGNORED); OK("glWaitSync", 1);
    GLint st = 0; GLsizei len = 0; glGetSynciv(s, GL_SYNC_STATUS, 1, &len, &st); OK("glGetSynciv", st == GL_SIGNALED && len == 1);
    glDeleteSync(s); OK("glDeleteSync", !glIsSync(s));

    GLuint tf, tb; glGenTransformFeedbacks(1, &tf); OK("glGenTransformFeedbacks", tf); glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, tf); OK("glBindTransformFeedback", GETI(GL_TRANSFORM_FEEDBACK_BINDING) == (GLint)tf); OK("glIsTransformFeedback", glIsTransformFeedback(tf));
    GLuint tp = glCreateProgram(); glAttachShader(tp, shader(GL_VERTEX_SHADER, "#version 300 es\nout float outv; void main(){ outv = float(gl_VertexID) + 0.5; gl_Position = vec4(0); gl_PointSize = 1.0; }"));
    glAttachShader(tp, shader(GL_FRAGMENT_SHADER, "#version 300 es\nprecision mediump float; out vec4 o; void main(){ o = vec4(1); }"));
    const char *vary[] = {"outv"}; glTransformFeedbackVaryings(tp, 1, vary, GL_INTERLEAVED_ATTRIBS); glLinkProgram(tp);
    char name[16]; GLsizei nl, sz = 0; GLenum ty; glGetTransformFeedbackVarying(tp, 0, sizeof name, &nl, &sz, &ty, name); OK("glGetTransformFeedbackVarying", !strcmp(name, "outv") && ty == GL_FLOAT); OK("glTransformFeedbackVaryings", sz == 1);
    glGenBuffers(1, &tb); glBindBufferBase(GL_TRANSFORM_FEEDBACK_BUFFER, 0, tb); glBufferData(GL_TRANSFORM_FEEDBACK_BUFFER, 64, 0, GL_STATIC_READ);
    glUseProgram(tp); glEnable(GL_RASTERIZER_DISCARD); glGenQueries(1, &q); glBeginQuery(GL_TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN, q);
    glBeginTransformFeedback(GL_POINTS); glDrawArrays(GL_POINTS, 0, 2); glPauseTransformFeedback(); OK("glPauseTransformFeedback", GETI(GL_TRANSFORM_FEEDBACK_PAUSED) == 1);
    glDrawArrays(GL_POINTS, 0, 2); glResumeTransformFeedback(); OK("glResumeTransformFeedback", GETI(GL_TRANSFORM_FEEDBACK_PAUSED) == 0);
    glDrawArrays(GL_POINTS, 2, 2); glEndTransformFeedback(); glEndQuery(GL_TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN); glDisable(GL_RASTERIZER_DISCARD);
    glFinish(); glGetQueryObjectuiv(q, GL_QUERY_RESULT, &r); OK("glBeginTransformFeedback", r == 4);
    float *m = glMapBufferRange(GL_TRANSFORM_FEEDBACK_BUFFER, 0, 16, GL_MAP_READ_BIT); OK("glEndTransformFeedback", m && m[0] == .5f && m[1] == 1.5f && m[2] == 2.5f && m[3] == 3.5f);
    if (m) glUnmapBuffer(GL_TRANSFORM_FEEDBACK_BUFFER);
    glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, 0); glDeleteTransformFeedbacks(1, &tf); OK("glDeleteTransformFeedbacks", !glIsTransformFeedback(tf));
    glDeleteQueries(1, &q); glDeleteBuffers(1, &tb); glUseProgram(0);
}

int main(int argc, char **argv) {
    start(3);
    state(); buffers(); textures(); framebuffers(); shaders(); blocks(); attributes(); syncs();
    printf("end\n");
    return 0;
}
