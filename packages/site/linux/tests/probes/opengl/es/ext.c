/* Every GL extension announced, used as an OpenGL ES 2.0 program uses it. Linux (Mesa) is the judge; an extension this
 * card has not is not announced, and prints "ok <name> absent". */
#include "common.h"
#include <GLES2/gl2ext.h>
#include "check.h"

static int has(const char *name) { return strstr((const char *)glGetString(GL_EXTENSIONS), name) != NULL; }
#define NEEDS(n) if (!has(n)) printf("ok %s absent\n", n); else
#define P(type, n) type n = (type)eglGetProcAddress(#n)

static GLuint program(const char *f) {
    const char *v = "attribute vec2 pos; varying vec2 uv; void main(){ uv = pos * 0.5 + 0.5; gl_Position = vec4(pos, 0.0, 1.0); }";
    GLuint p = glCreateProgram(), a = glCreateShader(GL_VERTEX_SHADER), b = glCreateShader(GL_FRAGMENT_SHADER);
    glShaderSource(a, 1, &v, 0); glShaderSource(b, 1, &f, 0); glCompileShader(a); glCompileShader(b);
    glAttachShader(p, a); glAttachShader(p, b); glBindAttribLocation(p, 0, "pos"); glLinkProgram(p);
    return p;
}
static const float quad[] = {-1, -1, 1, -1, -1, 1, 1, 1};
static GLuint screen, copy;

static unsigned pixel(void) { unsigned v = 0; glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &v); return v; }
static unsigned drawn(GLuint p) {
    glBindFramebuffer(GL_FRAMEBUFFER, screen); glViewport(0, 0, 64, 64); glUseProgram(p);
    glBindBuffer(GL_ARRAY_BUFFER, 0); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
    glClearColor(0, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT); glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
    return pixel();
}
static GLuint texture(GLenum format, int w, int h, GLenum ext, GLenum type, const void *data) {
    GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glTexImage2D(GL_TEXTURE_2D, 0, format, w, h, 0, ext, type, data);
    return t;
}
/* A texture of one value, sampled to the screen: red is what was read. */
static void sampled(const char *id, GLenum format, GLenum ext, GLenum type, const void *data, int red) {
    GLuint t = texture(format, 2, 2, ext, type, data);
    GLenum made = err();
    unsigned c = drawn(copy);
    CHECK(id, !made && !err() && abs((int)(c & 255) - red) <= 2, "error %#x read %d", made, (int)(c & 255));
    glDeleteTextures(1, &t);
}

static void formats(void) {
    float f[16]; for (int i = 0; i < 16; i++) f[i] = i % 4 == 3 ? 1 : 0.5f;
    unsigned short h[16]; for (int i = 0; i < 16; i++) h[i] = i % 4 == 3 ? 0x3c00 : 0x3800;
    unsigned short d16[4] = {0x8000, 0x8000, 0x8000, 0x8000};
    unsigned d32[4] = {0x80000000u, 0x80000000u, 0x80000000u, 0x80000000u}, ds[4] = {0x80000000u, 0x80000000u, 0x80000000u, 0x80000000u};
    NEEDS("GL_OES_texture_float") sampled("GL_OES_texture_float", GL_RGBA, GL_RGBA, GL_FLOAT, f, 128);
    NEEDS("GL_OES_texture_half_float") sampled("GL_OES_texture_half_float", GL_RGBA, GL_RGBA, GL_HALF_FLOAT_OES, h, 128);
    NEEDS("GL_OES_depth_texture") sampled("GL_OES_depth_texture", GL_DEPTH_COMPONENT, GL_DEPTH_COMPONENT, GL_UNSIGNED_SHORT, d16, 128);
    NEEDS("GL_OES_depth_texture") sampled("GL_OES_depth_texture.uint", GL_DEPTH_COMPONENT, GL_DEPTH_COMPONENT, GL_UNSIGNED_INT, d32, 128);
    NEEDS("GL_OES_packed_depth_stencil") sampled("GL_OES_packed_depth_stencil", GL_DEPTH_STENCIL_OES, GL_DEPTH_STENCIL_OES, GL_UNSIGNED_INT_24_8_OES, ds, 128);

    /* Render to a half float texture, as ES 2 post-processing does. */
    NEEDS("GL_EXT_color_buffer_half_float") {
        GLuint fb, t = texture(GL_RGBA, 4, 4, GL_RGBA, GL_HALF_FLOAT_OES, NULL);
        glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t, 0);
        CHECK("GL_EXT_color_buffer_half_float", glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE && !err(), "incomplete");
    }
    /* A depth texture as the depth buffer of a framebuffer: the shadow map. */
    NEEDS("GL_OES_depth_texture") {
        GLuint fb, t = texture(GL_DEPTH_COMPONENT, 4, 4, GL_DEPTH_COMPONENT, GL_UNSIGNED_SHORT, NULL), c = texture(GL_RGBA, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
        glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, c, 0);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, t, 0);
        CHECK("GL_OES_depth_texture.attach", glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE && !err(), "incomplete");
    }
    GLuint rb, fb; glGenRenderbuffers(1, &rb); glBindRenderbuffer(GL_RENDERBUFFER, rb); glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb);
    NEEDS("GL_OES_rgb8_rgba8") { glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8_OES, 4, 4); CHECK("GL_OES_rgb8_rgba8", !err(), "refused"); }
    NEEDS("GL_OES_depth24") { glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT24_OES, 4, 4); CHECK("GL_OES_depth24", !err(), "refused"); }
    NEEDS("GL_OES_packed_depth_stencil") { glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH24_STENCIL8_OES, 4, 4); CHECK("GL_OES_packed_depth_stencil.renderbuffer", !err(), "refused"); }
    glBindFramebuffer(GL_FRAMEBUFFER, 0);

    unsigned red5[25]; for (int i = 0; i < 25; i++) red5[i] = 0xff0000ff;
    NEEDS("GL_OES_texture_npot") sampled("GL_OES_texture_npot", GL_RGBA, GL_RGBA, GL_UNSIGNED_BYTE, red5, 255);
    NEEDS("GL_EXT_unpack_subimage") {
        unsigned px[16]; for (int i = 0; i < 16; i++) px[i] = i == 5 || i == 6 || i == 9 || i == 10 ? 0xff0000ff : 0xff000000;
        glPixelStorei(GL_UNPACK_ROW_LENGTH_EXT, 4); glPixelStorei(GL_UNPACK_SKIP_ROWS_EXT, 1); glPixelStorei(GL_UNPACK_SKIP_PIXELS_EXT, 1);
        sampled("GL_EXT_unpack_subimage", GL_RGBA, GL_RGBA, GL_UNSIGNED_BYTE, px, 255);
        glPixelStorei(GL_UNPACK_ROW_LENGTH_EXT, 0); glPixelStorei(GL_UNPACK_SKIP_ROWS_EXT, 0); glPixelStorei(GL_UNPACK_SKIP_PIXELS_EXT, 0);
    }
    unsigned short luminance = 0x8080;
    sampled("es2.luminance_alpha", GL_LUMINANCE_ALPHA, GL_LUMINANCE_ALPHA, GL_UNSIGNED_BYTE, (unsigned short[]){luminance, luminance, luminance, luminance}, 128);
}

/* The extensions a card may lack, each with what it is for. A block of one colour is what each compressed format holds. */
static void bits(unsigned char *block, int *at, unsigned value, int n) { for (int i = 0; i < n; i++, (*at)++) if (value >> i & 1) block[*at / 8] |= 1 << (*at % 8); }
static void compressed(const char *name, GLenum format, const unsigned char *block, int size) {
    GLuint t = texture(GL_RGBA, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
    glCompressedTexImage2D(GL_TEXTURE_2D, 0, format, 4, 4, 0, size, block);
    GLenum made = err();
    unsigned c = drawn(copy);
    GLenum used = err();
    CHECK(name, !made && !used && (c & 255) >= 250, "upload %#x draw %#x read %d", made, used, (int)(c & 255));
    glDeleteTextures(1, &t);
}
static void linear(const char *id, GLenum type, const void *data) {
    GLuint t = texture(GL_RGBA, 2, 1, GL_RGBA, type, data);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    unsigned c = drawn(copy);
    CHECK(id, !err() && abs((int)(c & 255) - 128) <= 4, "read %d", (int)(c & 255));
    glDeleteTextures(1, &t);
}
static void cards(void) {
    float two[8] = {0, 0, 0, 1, 1, 0, 0, 1};
    unsigned short half[8] = {0, 0, 0, 0x3c00, 0x3c00, 0, 0, 0x3c00};
    NEEDS("GL_OES_texture_float_linear") linear("GL_OES_texture_float_linear", GL_FLOAT, two);
    NEEDS("GL_OES_texture_half_float_linear") linear("GL_OES_texture_half_float_linear", GL_HALF_FLOAT_OES, half);
    NEEDS("GL_EXT_color_buffer_float") {
        GLuint fb, t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t); glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA32F, 64, 64);
        glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t, 0);
        GLenum status = glCheckFramebufferStatus(GL_FRAMEBUFFER);
        GLuint white = program("precision mediump float; void main(){ gl_FragColor = vec4(2.0, 0.0, 0.0, 1.0); }");
        glViewport(0, 0, 64, 64); glUseProgram(white); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        float got[4] = {0}; glReadPixels(1, 1, 1, 1, GL_RGBA, GL_FLOAT, got);
        GLenum e = err();
        CHECK("GL_EXT_color_buffer_float", status == GL_FRAMEBUFFER_COMPLETE && !e && got[0] == 2.0f, "status %#x error %#x read %f", status, e, got[0]);
        NEEDS("GL_EXT_float_blend") {
            glEnable(GL_BLEND); glBlendFunc(GL_ONE, GL_ONE); glDrawArrays(GL_TRIANGLE_STRIP, 0, 4); glDisable(GL_BLEND);
            glReadPixels(1, 1, 1, 1, GL_RGBA, GL_FLOAT, got); e = err();
            CHECK("GL_EXT_float_blend", !e && got[0] == 4.0f, "error %#x read %f", e, got[0]);
        }
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
    }
    NEEDS("GL_EXT_texture_filter_anisotropic") {
        float max = 0, got = 0; glGetFloatv(GL_MAX_TEXTURE_MAX_ANISOTROPY_EXT, &max);
        GLuint t = texture(GL_RGBA, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
        glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT, max); glGetTexParameterfv(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT, &got);
        GLenum e = err();
        CHECK("GL_EXT_texture_filter_anisotropic", !e && max >= 2 && got == max, "error %#x max %f got %f", e, max, got);
        glDeleteTextures(1, &t);
    }
    unsigned char dxt1[8] = {0x00, 0xf8, 0x00, 0xf8}, etc2[8] = {0xff, 0x00, 0x00, 0x00}, rgtc[8] = {0xff, 0xff};
    unsigned char astc[16] = {0xfc, 0xfd, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0, 0xff, 0xff};
    unsigned char bc7[16] = {0};
    int at = 0;
    bits(bc7, &at, 64, 7);
    for (int i = 0; i < 2; i++) bits(bc7, &at, 127, 7);
    for (int i = 0; i < 4; i++) bits(bc7, &at, 0, 7);
    for (int i = 0; i < 2; i++) bits(bc7, &at, 127, 7);
    bits(bc7, &at, 3, 2);
    NEEDS("GL_EXT_texture_compression_s3tc") compressed("GL_EXT_texture_compression_s3tc", GL_COMPRESSED_RGBA_S3TC_DXT1_EXT, dxt1, 8);
    NEEDS("GL_OES_compressed_ETC2_RGB8_texture") compressed("GL_OES_compressed_ETC2_RGB8_texture", GL_COMPRESSED_RGB8_ETC2, etc2, 8);
    NEEDS("GL_KHR_texture_compression_astc_ldr") compressed("GL_KHR_texture_compression_astc_ldr", GL_COMPRESSED_RGBA_ASTC_4x4_KHR, astc, 16);
    NEEDS("GL_EXT_texture_compression_bptc") compressed("GL_EXT_texture_compression_bptc", GL_COMPRESSED_RGBA_BPTC_UNORM_EXT, bc7, 16);
    NEEDS("GL_EXT_texture_compression_rgtc") compressed("GL_EXT_texture_compression_rgtc", GL_COMPRESSED_RED_RGTC1_EXT, rgtc, 8);
}

int main(void) {
    start(2);
    screen = 0;
    copy = program("precision mediump float; uniform sampler2D s; varying vec2 uv; void main(){ gl_FragColor = vec4(texture2D(s, uv).rrr, 1.0); }");
    formats();
    cards();
    glBindFramebuffer(GL_FRAMEBUFFER, 0);

    NEEDS("GL_OES_element_index_uint") {
        GLuint white = program("precision mediump float; void main(){ gl_FragColor = vec4(1.0); }");
        glUseProgram(white); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
        unsigned idx[6] = {0, 1, 2, 2, 1, 3}; glClear(GL_COLOR_BUFFER_BIT); glDrawElements(GL_TRIANGLES, 6, GL_UNSIGNED_INT, idx);
        CHECK("GL_OES_element_index_uint", pixel() == 0xffffffffu && !err(), "%#x", pixel());
    }
    NEEDS("GL_OES_vertex_array_object") {
        P(PFNGLGENVERTEXARRAYSOESPROC, glGenVertexArraysOES); P(PFNGLBINDVERTEXARRAYOESPROC, glBindVertexArrayOES);
        P(PFNGLISVERTEXARRAYOESPROC, glIsVertexArrayOES); P(PFNGLDELETEVERTEXARRAYSOESPROC, glDeleteVertexArraysOES);
        GLuint a = 0; glGenVertexArraysOES(1, &a); glBindVertexArrayOES(a); int is = glIsVertexArrayOES(a); glBindVertexArrayOES(0); glDeleteVertexArraysOES(1, &a);
        CHECK("GL_OES_vertex_array_object", is && !err(), "%d", is);
    }
    NEEDS("GL_EXT_instanced_arrays") {
        P(PFNGLDRAWARRAYSINSTANCEDEXTPROC, glDrawArraysInstancedEXT); P(PFNGLDRAWELEMENTSINSTANCEDEXTPROC, glDrawElementsInstancedEXT);
        P(PFNGLVERTEXATTRIBDIVISOREXTPROC, glVertexAttribDivisorEXT);
        glVertexAttribDivisorEXT(1, 1); glDrawArraysInstancedEXT(GL_TRIANGLE_STRIP, 0, 4, 2);
        unsigned char idx[3] = {0, 1, 2}; glDrawElementsInstancedEXT(GL_TRIANGLES, 3, GL_UNSIGNED_BYTE, idx, 2);
        CHECK("GL_EXT_instanced_arrays", glDrawArraysInstancedEXT && !err(), "error");
    }
    NEEDS("GL_EXT_draw_instanced") { P(PFNGLDRAWARRAYSINSTANCEDEXTPROC, glDrawArraysInstancedEXT); CHECK("GL_EXT_draw_instanced", glDrawArraysInstancedEXT != NULL, "none"); }
    NEEDS("GL_EXT_draw_buffers") {
        P(PFNGLDRAWBUFFERSEXTPROC, glDrawBuffersEXT); GLenum back = GL_BACK; glDrawBuffersEXT(1, &back);
        GLint max = 0; glGetIntegerv(GL_MAX_DRAW_BUFFERS_EXT, &max);
        CHECK("GL_EXT_draw_buffers", max >= 1 && !err(), "max %d", max);
    }
    NEEDS("GL_EXT_map_buffer_range") {
        P(PFNGLMAPBUFFERRANGEEXTPROC, glMapBufferRangeEXT); P(PFNGLUNMAPBUFFEROESPROC, glUnmapBufferOES);
        GLuint b; glGenBuffers(1, &b); glBindBuffer(GL_ARRAY_BUFFER, b); glBufferData(GL_ARRAY_BUFFER, 16, 0, GL_STATIC_DRAW);
        int *p = glMapBufferRangeEXT(GL_ARRAY_BUFFER, 0, 16, GL_MAP_WRITE_BIT_EXT); if (p) p[0] = 1;
        CHECK("GL_EXT_map_buffer_range", p && glUnmapBufferOES(GL_ARRAY_BUFFER) && !err(), "none");
        glDeleteBuffers(1, &b);
    }
    NEEDS("GL_EXT_discard_framebuffer") {
        P(PFNGLDISCARDFRAMEBUFFEREXTPROC, glDiscardFramebufferEXT);
        /* The default framebuffer is named GL_COLOR_EXT and its like. */
        GLenum what[2] = {GL_DEPTH_EXT, GL_STENCIL_EXT}; glBindFramebuffer(GL_FRAMEBUFFER, 0); glDiscardFramebufferEXT(GL_FRAMEBUFFER, 2, what);
        GLenum e = err(); CHECK("GL_EXT_discard_framebuffer", !e, "error %#x", e);
    }
    /* GL_OES_EGL_image is used by egl.c. */
    printf("end\n");
    return 0;
}
