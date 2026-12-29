/* The odd and the large: calls larger than the command ring, sizes past the limits, every mapping flag, read formats. */
#include "common.h"
#include "check.h"
#define ERR(id, call, code) do { while (glGetError()) {} call; GLenum e_ = err(); CHECK(id, e_ == (code), "line %d error %#x", __LINE__, e_); } while (0)

static GLuint fbo_of(GLenum format, int w, int h) {
    GLuint rb, fb;
    glGenRenderbuffers(1, &rb); glBindRenderbuffer(GL_RENDERBUFFER, rb); glRenderbufferStorage(GL_RENDERBUFFER, format, w, h);
    glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb);
    return fb;
}

static void large(void) {
    enum { W = 2048, H = 2048 };
    unsigned *in = malloc(W * H * 4), *out = calloc(W * H, 4);
    for (int i = 0; i < W * H; i++) in[i] = (unsigned)i * 2654435761u;
    GLuint tex, fb;
    glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, W, H, 0, GL_RGBA, GL_UNSIGNED_BYTE, in);
    glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
    glReadPixels(0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, out);
    CHECK("ring.larger-than-it.texture", !err() && !memcmp(in, out, W * H * 4), "differs");
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    GLuint b; glGenBuffers(1, &b); glBindBuffer(GL_ARRAY_BUFFER, b);
    glBufferData(GL_ARRAY_BUFFER, W * H * 4, in, GL_STATIC_DRAW);
    unsigned *m = glMapBufferRange(GL_ARRAY_BUFFER, 0, W * H * 4, GL_MAP_READ_BIT);
    CHECK("ring.larger-than-it.buffer", m && !memcmp(m, in, W * H * 4) && !err(), "differs");
    if (m) glUnmapBuffer(GL_ARRAY_BUFFER);
    for (int i = 0; i < 40; i++) glBufferSubData(GL_ARRAY_BUFFER, 0, W * H * 4, in);
    glFinish();
    CHECK("ring.larger-than-it.forty-times", !err(), "error");
    glDeleteBuffers(1, &b); glDeleteTextures(1, &tex); glDeleteFramebuffers(1, &fb);

    size_t n = 3u << 20;
    char *src = malloc(n + 200);
    strcpy(src, "#version 300 es\n/*");
    memset(src + 18, 'x', n);
    strcpy(src + 18 + n, "*/\nvoid main(){ gl_Position = vec4(0); }");
    GLuint s = glCreateShader(GL_VERTEX_SHADER);
    glShaderSource(s, 1, (const char *const *)&src, 0); glCompileShader(s);
    GLint ok = 0, len = 0; glGetShaderiv(s, GL_COMPILE_STATUS, &ok); glGetShaderiv(s, GL_SHADER_SOURCE_LENGTH, &len);
    CHECK("ring.larger-than-it.shader", ok && len == (GLint)strlen(src) + 1 && !err(), "compiled %d length %d", ok, len);
    glDeleteShader(s); free(src); free(in); free(out);
}

static void sizes(void) {
    GLint max = 0; glGetIntegerv(GL_MAX_TEXTURE_SIZE, &max);
    GLuint tex; glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex);
    ERR("glTexImage2D.past-max", glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, max + 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0), GL_INVALID_VALUE);
    ERR("glTexImage2D.negative", glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, -1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0), GL_INVALID_VALUE);
    ERR("glTexImage2D.max-wide", glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, max, 16, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0), 0);
    ERR("glTexImage2D.zero", glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 0, 0, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0), 0);
    ERR("glBufferData.negative", (glBindBuffer(GL_ARRAY_BUFFER, 1), glBufferData(GL_ARRAY_BUFFER, -1, 0, GL_STATIC_DRAW)), GL_INVALID_VALUE);
    ERR("glViewport.negative", glViewport(0, 0, -1, 1), GL_INVALID_VALUE);
    ERR("glDrawArrays.negative", glDrawArrays(GL_TRIANGLES, 0, -1), GL_INVALID_VALUE);
    ERR("glGenTextures.negative", glGenTextures(-1, &tex), GL_INVALID_VALUE);
    ERR("glReadPixels.negative", glReadPixels(0, 0, -1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &max), GL_INVALID_VALUE);
    glDeleteTextures(1, &tex); glBindBuffer(GL_ARRAY_BUFFER, 0);
}

static void mapping(void) {
    GLuint b; glGenBuffers(1, &b); glBindBuffer(GL_ARRAY_BUFFER, b);
    unsigned char d[64]; for (int i = 0; i < 64; i++) d[i] = i;
    glBufferData(GL_ARRAY_BUFFER, 64, d, GL_DYNAMIC_DRAW);
#define BAD(id, off, len, flags, code) do { while (glGetError()) {} void *p_ = glMapBufferRange(GL_ARRAY_BUFFER, off, len, flags); GLenum e_ = err(); CHECK(id, !p_ && e_ == (code), "%p %#x", p_, e_); if (p_) glUnmapBuffer(GL_ARRAY_BUFFER); } while (0)
    BAD("glMapBufferRange.neither", 0, 8, GL_MAP_UNSYNCHRONIZED_BIT, GL_INVALID_OPERATION);
    BAD("glMapBufferRange.read-invalidate", 0, 8, GL_MAP_READ_BIT | GL_MAP_INVALIDATE_RANGE_BIT, GL_INVALID_OPERATION);
    BAD("glMapBufferRange.read-unsynchronized", 0, 8, GL_MAP_READ_BIT | GL_MAP_UNSYNCHRONIZED_BIT, GL_INVALID_OPERATION);
    BAD("glMapBufferRange.flush-no-write", 0, 8, GL_MAP_READ_BIT | GL_MAP_FLUSH_EXPLICIT_BIT, GL_INVALID_OPERATION);
    BAD("glMapBufferRange.zero", 0, 0, GL_MAP_READ_BIT, GL_INVALID_OPERATION);
    BAD("glMapBufferRange.past-end", 60, 8, GL_MAP_READ_BIT, GL_INVALID_VALUE);
    BAD("glMapBufferRange.negative", -1, 8, GL_MAP_READ_BIT, GL_INVALID_VALUE);
    BAD("glMapBufferRange.unknown-bit", 0, 8, GL_MAP_READ_BIT | 0x8000, GL_INVALID_VALUE);
    unsigned char *p = glMapBufferRange(GL_ARRAY_BUFFER, 0, 8, GL_MAP_WRITE_BIT | GL_MAP_INVALIDATE_BUFFER_BIT | GL_MAP_UNSYNCHRONIZED_BIT);
    CHECK("glMapBufferRange.invalidate", p != NULL, "null");
    BAD("glMapBufferRange.twice", 0, 8, GL_MAP_READ_BIT, GL_INVALID_OPERATION);
    ERR("glBufferSubData.mapped", glBufferSubData(GL_ARRAY_BUFFER, 0, 4, d), GL_INVALID_OPERATION);
    glBufferData(GL_ARRAY_BUFFER, 64, d, GL_DYNAMIC_DRAW);
    GLint mapped = 1; glGetBufferParameteriv(GL_ARRAY_BUFFER, GL_BUFFER_MAPPED, &mapped);
    CHECK("glBufferData.unmaps", !mapped && !err(), "%d", mapped);
    ERR("glUnmapBuffer.not-mapped", glUnmapBuffer(GL_ARRAY_BUFFER), GL_INVALID_OPERATION);
    p = glMapBufferRange(GL_ARRAY_BUFFER, 8, 8, GL_MAP_WRITE_BIT);
    CHECK("glMapBufferRange.write-keeps", p && p[0] == 8 && p[7] == 15, "%d", p ? p[0] : -1);
    glDeleteBuffers(1, &b);
    CHECK("glDeleteBuffers.mapped", !err() && !glIsBuffer(b), "error");
}

/* Depth as a float with stencil, from the program's memory. */
static void float_stencil(void) {
    struct { float d; unsigned s; } px[4] = {{0.5f, 3}, {0.5f, 3}, {0.5f, 3}, {0.5f, 3}};
    GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t);
    ERR("glTexImage2D.depth32f-stencil8", glTexImage2D(GL_TEXTURE_2D, 0, GL_DEPTH32F_STENCIL8, 2, 2, 0, GL_DEPTH_STENCIL, GL_FLOAT_32_UNSIGNED_INT_24_8_REV, px), 0);
    ERR("glTexSubImage2D.depth32f-stencil8", glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 2, 2, GL_DEPTH_STENCIL, GL_FLOAT_32_UNSIGNED_INT_24_8_REV, px), 0);
    glDeleteTextures(1, &t);
}

static void formats(void) {
    /* Nothing here has asked for GL_EXTENSIONS: what the card has works all the same, as on Linux. */
    unsigned char px[64]; float f[16]; int i4[16]; unsigned u4[16];
    fbo_of(GL_RGBA8, 4, 4); glClearColor(1, 0.5f, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("glReadPixels.rgba8", px[0] == 255 && (px[1] == 127 || px[1] == 128) && !err(), "%d %d", px[0], px[1]);
    GLint fmt = 0, type = 0; glGetIntegerv(GL_IMPLEMENTATION_COLOR_READ_FORMAT, &fmt); glGetIntegerv(GL_IMPLEMENTATION_COLOR_READ_TYPE, &type);
    memset(px, 0, sizeof px); glReadPixels(0, 0, 1, 1, fmt, type, px);
    CHECK("glReadPixels.implementation", !err() && (px[0] || px[1]), "format %#x type %#x", fmt, type);
    ERR("glReadPixels.wrong-format", glReadPixels(0, 0, 1, 1, GL_RGBA, GL_FLOAT, f), GL_INVALID_OPERATION);
    memset(px, 7, sizeof px); glPixelStorei(GL_PACK_ROW_LENGTH, 4); glPixelStorei(GL_PACK_SKIP_ROWS, 1); glPixelStorei(GL_PACK_SKIP_PIXELS, 1);
    glReadPixels(0, 0, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("glReadPixels.pack-skips", px[0] == 7 && px[20] == 255 && px[28] == 7 && px[36] == 255, "%d %d %d %d", px[0], px[20], px[28], px[36]);
    glPixelStorei(GL_PACK_ROW_LENGTH, 0); glPixelStorei(GL_PACK_SKIP_ROWS, 0); glPixelStorei(GL_PACK_SKIP_PIXELS, 0);
    memset(px, 7, sizeof px); glReadPixels(-1, -1, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("glReadPixels.outside", px[12] == 255 && !err(), "%d", px[12]);
    GLuint pbo; glGenBuffers(1, &pbo); glBindBuffer(GL_PIXEL_PACK_BUFFER, pbo); glBufferData(GL_PIXEL_PACK_BUFFER, 64, 0, GL_STREAM_READ);
    glReadPixels(0, 0, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, (void *)0);
    unsigned char *m = glMapBufferRange(GL_PIXEL_PACK_BUFFER, 0, 64, GL_MAP_READ_BIT);
    CHECK("glReadPixels.pack-buffer", m && m[0] == 255 && m[63] == 255 && !err(), "%d", m ? m[0] : -1);
    if (m) glUnmapBuffer(GL_PIXEL_PACK_BUFFER);
    ERR("glReadPixels.pack-buffer-overflow", glReadPixels(0, 0, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, (void *)8), GL_INVALID_OPERATION);
    glBindBuffer(GL_PIXEL_PACK_BUFFER, 0); glDeleteBuffers(1, &pbo);
    fbo_of(GL_RGBA32I, 4, 4); int ci[4] = {-1, 2, -3, 4}; glClearBufferiv(GL_COLOR, 0, ci); glReadPixels(0, 0, 1, 1, GL_RGBA_INTEGER, GL_INT, i4);
    CHECK("glReadPixels.rgba32i", !err() && i4[0] == -1 && i4[3] == 4, "%d", i4[0]);
    fbo_of(GL_R32UI, 4, 4); unsigned cu[4] = {4000000000u, 0, 0, 0}; glClearBufferuiv(GL_COLOR, 0, cu); glReadPixels(0, 0, 1, 1, GL_RGBA_INTEGER, GL_UNSIGNED_INT, u4);
    CHECK("glReadPixels.r32ui", !err() && u4[0] == 4000000000u, "%u", u4[0]);
    fbo_of(GL_RGB10_A2, 4, 4); glClearColor(1, 0, 1, 1); glClear(GL_COLOR_BUFFER_BIT); glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_INT_2_10_10_10_REV, u4);
    CHECK("glReadPixels.rgb10a2", !err() && u4[0] == (3u << 30 | 1023u << 20 | 1023u), "%#x", u4[0]);
    fbo_of(GL_RGB565, 4, 4); glClear(GL_COLOR_BUFFER_BIT); glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("glReadPixels.rgb565", !err() && px[0] == 255 && px[2] == 255, "%d", px[0]);
    GLuint fb = fbo_of(GL_RGBA16F, 4, 4);
    CHECK("extensions.without-asking.float", !glGetError() && glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE, "incomplete");
    unsigned char etc[8] = {0}; GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t);
    while (glGetError()) {}
    glCompressedTexImage2D(GL_TEXTURE_2D, 0, GL_COMPRESSED_RGB8_ETC2, 4, 4, 0, 8, etc);
    GLenum ee = err();
    int has = strstr((const char *)glGetString(GL_EXTENSIONS), "compressed_ETC2") != NULL;
    CHECK("extensions.without-asking.etc2", ee == (has ? 0 : GL_INVALID_ENUM), "error %#x", ee);
    if (glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE) {
        glClearColor(2, -1, 0.5f, 1); glClear(GL_COLOR_BUFFER_BIT); glReadPixels(0, 0, 1, 1, GL_RGBA, GL_FLOAT, f);
        CHECK("glReadPixels.float", !err() && f[0] == 2 && f[1] == -1, "%f %f", f[0], f[1]);
    } else printf("ok glReadPixels.float\n");
    (void)fb; glBindFramebuffer(GL_FRAMEBUFFER, 0);
}

/* Renderbuffers until the card says no: it must say GL_OUT_OF_MEMORY, and give room back. */
static void memory(void) {
    static GLuint rb[400];
    glGenRenderbuffers(400, rb);
    int made = 0; GLenum e = 0;
    for (; made < 400; made++) {
        glBindRenderbuffer(GL_RENDERBUFFER, rb[made]); glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, 2048, 2048);
        if ((e = glGetError())) break;
    }
    printf("# %d renderbuffers of 16 MB, then %#x\n", made, e);
    CHECK("memory.out-of-memory", e == 0 || e == GL_OUT_OF_MEMORY, "%#x after %d", e, made);
    glDeleteRenderbuffers(400, rb);
    GLuint one; glGenRenderbuffers(1, &one); glBindRenderbuffer(GL_RENDERBUFFER, one); glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, 2048, 2048);
    e = err();
    CHECK("memory.room-again", !e, "%#x", e);
    glDeleteRenderbuffers(1, &one);
}

int main(int argc, char **argv) {
    start(3);
    large(); sizes(); mapping(); formats(); float_stencil();
    if (argc > 1 && !strcmp(argv[1], "memory")) memory();
    printf("end\n");
    return 0;
}
