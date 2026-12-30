/* Asks every getter for every enum of the headers, and prints what each one answers or which error it gives. The same
 * program on Linux says which pnames a getter takes: compare the two. */
#include "common.h"

static const struct { GLenum value; const char *name; } enums[] = {
#include "enums.inc"
};
#define N (sizeof enums / sizeof *enums)

static GLuint prog, vs, fs, tex, rb, fbo, buf, sampler, query, vao, tf;

static GLuint compile(GLenum kind, const char *src) {
    GLuint s = glCreateShader(kind);
    glShaderSource(s, 1, &src, 0);
    glCompileShader(s);
    return s;
}

static void objects(void) {
    vs = compile(GL_VERTEX_SHADER, "#version 300 es\nin vec4 p; uniform U { vec4 c[2]; }; out vec4 v; void main(){ v=c[1]; gl_Position=p; }");
    fs = compile(GL_FRAGMENT_SHADER, "#version 300 es\nprecision mediump float; in vec4 v; out vec4 o; uniform float u; void main(){ o=v*u; }");
    prog = glCreateProgram();
    glAttachShader(prog, vs); glAttachShader(prog, fs);
    const char *out[] = {"v"};
    glTransformFeedbackVaryings(prog, 1, out, GL_INTERLEAVED_ATTRIBS);
    glLinkProgram(prog); glUseProgram(prog);
    glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0);
    glGenRenderbuffers(1, &rb); glBindRenderbuffer(GL_RENDERBUFFER, rb); glRenderbufferStorage(GL_RENDERBUFFER, GL_RGB565, 8, 4);
    glGenFramebuffers(1, &fbo); glBindFramebuffer(GL_FRAMEBUFFER, fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
    glGenBuffers(1, &buf); glBindBuffer(GL_ARRAY_BUFFER, buf); glBufferData(GL_ARRAY_BUFFER, 64, 0, GL_DYNAMIC_COPY);
    glGenSamplers(1, &sampler); glGenQueries(1, &query); glBeginQuery(GL_ANY_SAMPLES_PASSED, query); glEndQuery(GL_ANY_SAMPLES_PASSED);
    glGenVertexArrays(1, &vao); glGenTransformFeedbacks(1, &tf);
    while (glGetError()) {}
}

/* One line for a pname that is taken; a refused one is silent unless it is refused with another error. */
static void answer(const char *getter, const char *name, int count, const long long *v) {
    GLenum e = glGetError();
    if (e == GL_INVALID_ENUM) return;
    if (e) { printf("%s %s error %#x\n", getter, name, e); return; }
    printf("%s %s", getter, name);
    for (int i = 0; i < count; i++) printf(" %lld", v[i]);
    printf("\n");
}

static int length(GLenum p) {
    switch (p) {
    case GL_ALIASED_LINE_WIDTH_RANGE: case GL_ALIASED_POINT_SIZE_RANGE: case GL_DEPTH_RANGE: case GL_MAX_VIEWPORT_DIMS: return 2;
    case GL_BLEND_COLOR: case GL_COLOR_CLEAR_VALUE: case GL_COLOR_WRITEMASK: case GL_SCISSOR_BOX: case GL_VIEWPORT: return 4;
    default: return 1;
    }
}

#define SWEEP(getter, type, call)                                                              \
    for (unsigned i = 0; i < N; i++) {                                                         \
        type x[512]; long long v[4] = {0}; memset(x, 0, sizeof x); GLenum p = enums[i].value;  \
        while (glGetError()) {}                                                                \
        call;                                                                                  \
        for (int k = 0; k < 4; k++) v[k] = (long long)x[k];                                    \
        answer(getter, enums[i].name, length(p), v);                                           \
    }

int main(int argc, char **argv) {
    int version = argc > 1 ? atoi(argv[1]) : 3;
    start(version);
    printf("== default context\n");
    SWEEP("glGetIntegerv", GLint, glGetIntegerv(p, x))
    SWEEP("glGetBooleanv", GLboolean, glGetBooleanv(p, x))
    SWEEP("glGetFloatv", GLfloat, glGetFloatv(p, x))
    SWEEP("glGetInteger64v", GLint64, glGetInteger64v(p, x))
    SWEEP("glIsEnabled", GLint, x[0] = glIsEnabled(p))
    SWEEP("glEnable", GLint, (glEnable(p), glDisable(p)))
    printf("== objects\n");
    objects();
    SWEEP("glGetIntegerv+obj", GLint, glGetIntegerv(p, x))
    SWEEP("glGetTexParameteriv", GLint, glGetTexParameteriv(GL_TEXTURE_2D, p, x))
    SWEEP("glGetTexParameterfv", GLfloat, glGetTexParameterfv(GL_TEXTURE_2D, p, x))
    SWEEP("glGetSamplerParameteriv", GLint, glGetSamplerParameteriv(sampler, p, x))
    SWEEP("glGetSamplerParameterfv", GLfloat, glGetSamplerParameterfv(sampler, p, x))
    SWEEP("glGetBufferParameteriv", GLint, glGetBufferParameteriv(GL_ARRAY_BUFFER, p, x))
    SWEEP("glGetBufferParameteri64v", GLint64, glGetBufferParameteri64v(GL_ARRAY_BUFFER, p, x))
    SWEEP("glGetBufferPointerv", GLint, glGetBufferPointerv(GL_ARRAY_BUFFER, p, (void **)x))
    SWEEP("glGetRenderbufferParameteriv", GLint, glGetRenderbufferParameteriv(GL_RENDERBUFFER, p, x))
    SWEEP("glGetFramebufferAttachmentParameteriv", GLint, glGetFramebufferAttachmentParameteriv(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, p, x))
    SWEEP("glGetProgramiv", GLint, glGetProgramiv(prog, p, x))
    SWEEP("glGetShaderiv", GLint, glGetShaderiv(vs, p, x))
    SWEEP("glGetVertexAttribiv", GLint, glGetVertexAttribiv(0, p, x))
    SWEEP("glGetVertexAttribfv", GLfloat, glGetVertexAttribfv(0, p, x))
    SWEEP("glGetVertexAttribIiv", GLint, glGetVertexAttribIiv(0, p, x))
    SWEEP("glGetQueryiv", GLint, glGetQueryiv(GL_ANY_SAMPLES_PASSED, p, x))
    SWEEP("glGetQueryObjectuiv", GLuint, glGetQueryObjectuiv(query, p, x))
    GLuint index = 0;
    SWEEP("glGetActiveUniformsiv", GLint, glGetActiveUniformsiv(prog, 1, &index, p, x))
    SWEEP("glGetActiveUniformBlockiv", GLint, glGetActiveUniformBlockiv(prog, 0, p, x))
    SWEEP("glGetIntegeri_v", GLint, glGetIntegeri_v(p, 0, x))
    SWEEP("glGetInteger64i_v", GLint64, glGetInteger64i_v(p, 0, x))
    GLsync fence = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
    glFinish();
    SWEEP("glGetSynciv", GLint, glGetSynciv(fence, p, 1, 0, x))
    SWEEP("glGetInternalformativ", GLint, glGetInternalformativ(GL_RENDERBUFFER, GL_RGBA8, p, 1, x))
    SWEEP("glGetString", GLint, x[0] = glGetString(p) != 0)
    printf("end\n");
    return 0;
}
