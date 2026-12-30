/* What the getters refuse, and what they say of the default framebuffer. Linux (Mesa) is the judge. */
#include "common.h"
#include "check.h"

int main(void) {
    start(3);
    static const GLenum strings[] = {GL_VENDOR, GL_RENDERER, GL_VERSION, GL_SHADING_LANGUAGE_VERSION};
    for (int i = 0; i < 4; i++) {
        GLint v = 77;
        glGetIntegerv(strings[i], &v);
        GLenum e = err();
        CHECK("glGetIntegerv.string-name", e == GL_INVALID_ENUM && v == 77, "%#x gives error %#x value %d", strings[i], e, v);
    }
    GLboolean on = glIsEnabled(GL_LINE_WIDTH);
    GLenum e = err();
    CHECK("glIsEnabled.not-a-cap", !on && e == GL_INVALID_ENUM, "enabled %d error %#x", on, e);
    on = glIsEnabled(GL_DITHER);
    CHECK("glIsEnabled.cap", on && err() == 0, "%d", on);

    GLuint buf;
    glGenBuffers(1, &buf); glBindBuffer(GL_ARRAY_BUFFER, buf); glBufferData(GL_ARRAY_BUFFER, 16, 0, GL_STATIC_DRAW);
    void *p = (void *)&buf;
    glGetBufferPointerv(GL_ARRAY_BUFFER, GL_BUFFER_SIZE, &p);
    e = err();
    CHECK("glGetBufferPointerv.wrong-pname", e == GL_INVALID_ENUM && p == (void *)&buf, "error %#x", e);
    glGetBufferPointerv(GL_ARRAY_BUFFER, GL_BUFFER_MAP_POINTER, &p);
    CHECK("glGetBufferPointerv", err() == 0 && p == NULL, "%p", p);

    GLint n[16] = {0};
    glGetInternalformativ(GL_RENDERBUFFER, GL_RGBA8, GL_DEPTH_TEST, 1, n);
    e = err();
    CHECK("glGetInternalformativ.wrong-pname", e == GL_INVALID_ENUM, "error %#x value %d", e, n[0]);
    glGetInternalformativ(GL_RENDERBUFFER, GL_RGBA8, GL_NUM_SAMPLE_COUNTS, 1, n);
    CHECK("glGetInternalformativ", err() == 0 && n[0] >= 1, "%d", n[0]);

    GLuint prog = glCreateProgram();
    GLint hint = 77;
    glGetProgramiv(prog, GL_PROGRAM_BINARY_RETRIEVABLE_HINT, &hint);
    e = err();
    CHECK("glGetProgramiv.retrievable-hint", e == 0 && hint == 0, "error %#x value %d", e, hint);
    glGetProgramiv(prog, GL_NUM_PROGRAM_BINARY_FORMATS, &hint);
    e = err();
    CHECK("glGetProgramiv.wrong-pname", e == GL_INVALID_ENUM, "error %#x value %d", e, hint);

    GLint v = 0;
    glGetIntegerv(GL_DRAW_BUFFER0, &v);
    CHECK("glGet.DRAW_BUFFER0.default", v == GL_BACK, "%#x", v);
    glGetIntegerv(GL_READ_BUFFER, &v);
    CHECK("glGet.READ_BUFFER.default", v == GL_BACK, "%#x", v);
    for (int i = 1; i < 4; i++) {
        v = -1;
        glGetIntegerv(GL_DRAW_BUFFER0 + i, &v);
        CHECK("glGet.DRAW_BUFFERi.default", v == GL_NONE, "%d is %#x", i, v);
    }
    GLint64 whole = 0;
    glGetInteger64v(GL_MAX_ELEMENT_INDEX, &whole);
    glGetIntegerv(GL_MAX_ELEMENT_INDEX, &v);
    CHECK("glGetIntegerv.clamped-element-index", v == (whole > 2147483647 ? 2147483647 : (GLint)whole), "%d of %lld", v, (long long)whole);
    glGetInteger64v(GL_MAX_SERVER_WAIT_TIMEOUT, &whole);
    glGetIntegerv(GL_MAX_SERVER_WAIT_TIMEOUT, &v);
    CHECK("glGetIntegerv.clamped-wait-timeout", v == (whole > 2147483647 ? 2147483647 : (GLint)whole), "%d of %lld", v, (long long)whole);
    glStencilMask(0xffffffffu);
    glGetIntegerv(GL_STENCIL_WRITEMASK, &v);
    CHECK("glGetIntegerv.stencil-mask-low-bits", (v & 0xff) == 0xff && v > 0, "%d", v);
    GLint64 w = 0;
    glClearDepthf(1);
    glGetInteger64v(GL_DEPTH_CLEAR_VALUE, &w);
    CHECK("glGetInteger64v.depth-spans-integers", w == 2147483647, "%lld", (long long) w);
    GLsizei count = -1;
    GLuint attached[1];
    glGetAttachedShaders(prog, -1, &count, attached);
    e = err();
    CHECK("glGetAttachedShaders.negative-count", e == GL_INVALID_VALUE, "error %#x", e);
    GLuint lod;
    glGenSamplers(1, &lod);
    glSamplerParameterf(lod, GL_TEXTURE_MIN_LOD, -74.6f);
    glGetSamplerParameteriv(lod, GL_TEXTURE_MIN_LOD, &v);
    CHECK("glGetSamplerParameteriv.rounded", v == -75, "%d", v);
    const char *bad = "void main(){ gl_Position = vec4(x); }";
    GLuint broken = glCreateShader(GL_VERTEX_SHADER);
    glShaderSource(broken, 1, &bad, 0);
    glCompileShader(broken);
    GLint length = 0;
    char log[2048];
    GLsizei written = 0;
    glGetShaderiv(broken, GL_INFO_LOG_LENGTH, &length);
    glGetShaderInfoLog(broken, sizeof log, &written, log);
    CHECK("glGetShaderiv.log-length", written > 0 && written == length - 1, "length %d written %d", length, (int)written);
    printf("end\n");
    return 0;
}
