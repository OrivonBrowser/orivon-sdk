/* A count and an array: a count that is negative, 0 or past the limit is an OpenGL error before the array is read, where
 * Linux finds it before that, and never the program's end. Each line is what was seen; Mesa's lines are the expectation. */
#include "../es/common.h"
#include "../es/check.h"

static GLuint shader(GLenum kind, const char *source) {
    GLuint s = glCreateShader(kind);
    glShaderSource(s, 1, &source, NULL);
    glCompileShader(s);
    return s;
}
#define SAY(id, call) do { call; printf("%s %x\n", id, err()); } while (0)

int main(void) {
    start(3);
    GLuint p = glCreateProgram();
    glAttachShader(p, shader(GL_VERTEX_SHADER, "#version 300 es\nuniform vec4 one; uniform vec4 many[4]; out vec4 v; void main() { v = one + many[1] + many[3]; gl_Position = v; }"));
    glAttachShader(p, shader(GL_FRAGMENT_SHADER, "#version 300 es\nprecision highp float; in vec4 v; layout(std140) uniform B { vec4 b[2]; float x00,x01,x02,x03,x04,x05,x06,x07,x08,x09,x10,x11,x12,x13,x14,x15,x16,x17,x18,x19,x20,x21,x22,x23,x24,x25,x26,x27,x28,x29,x30,x31,x32,x33,x34,x35,x36,x37,x38,x39,x40,x41,x42,x43,x44,x45,x46,x47,x48,x49,x50,x51,x52,x53,x54,x55,x56,x57,x58,x59,x60,x61,x62,x63,x64,x65,x66,x67,x68,x69; }; out vec4 o; void main() { o = v + b[1] + vec4(x00 + x69); }"));
    const char *one[1] = {"v"};
    GLint most = 0;
    glGetIntegerv(GL_MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS, &most);
    SAY("varyings.too-many", glTransformFeedbackVaryings(p, most + 1, one, GL_SEPARATE_ATTRIBS));
    SAY("varyings.far-too-many", glTransformFeedbackVaryings(p, 0x7fffffff, one, GL_SEPARATE_ATTRIBS));
    SAY("varyings.negative", glTransformFeedbackVaryings(p, -1, one, GL_SEPARATE_ATTRIBS));
    SAY("varyings.mode", glTransformFeedbackVaryings(p, 1, one, GL_TRIANGLES));
    SAY("varyings.none", glTransformFeedbackVaryings(p, 0, NULL, GL_SEPARATE_ATTRIBS));
    glLinkProgram(p); glUseProgram(p);
    GLint ok = 0; glGetProgramiv(p, GL_LINK_STATUS, &ok); printf("linked %d %x\n", ok, err());

    float four[16]; for (int i = 0; i < 16; i++) four[i] = i;
    GLint at = glGetUniformLocation(p, "many"), solo = glGetUniformLocation(p, "one");
    SAY("uniform.past-the-array", glUniform4fv(at, 0x7ffffff, four));
    SAY("uniform.wraps", glUniform4fv(at, 0x10000001, four));
    float back[4] = {0}; glGetUniformfv(p, glGetUniformLocation(p, "many[3]"), back); printf("uniform.last %g %g %x\n", back[0], back[3], err());
    SAY("uniform.not-an-array", glUniform4fv(solo, 0x7ffffff, four));
    SAY("uniform.negative", glUniform4fv(at, -1, four));
    SAY("uniform.none", glUniform4fv(at, 0, four));

    GLenum draw[1] = {GL_BACK};
    GLint buffers = 0; glGetIntegerv(GL_MAX_DRAW_BUFFERS, &buffers);
    SAY("drawbuffers.too-many", glDrawBuffers(buffers + 1, draw));
    SAY("drawbuffers.far-too-many", glDrawBuffers(0x7fffffff, draw));
    SAY("drawbuffers.negative", glDrawBuffers(-1, draw));
    GLenum depth[40]; for (int i = 0; i < 40; i++) depth[i] = GL_DEPTH;
    SAY("invalidate.forty", glInvalidateFramebuffer(GL_FRAMEBUFFER, 40, depth));
    SAY("invalidate.negative", glInvalidateFramebuffer(GL_FRAMEBUFFER, -1, depth));

    /* More than sixty-four at once. */
    static char names[100][8]; const char *list[100]; GLuint index[100]; GLint sizes[100]; int good = 0;
    for (int i = 0; i < 100; i++) { snprintf(names[i], 8, "x%02d", i % 70); list[i] = names[i]; index[i] = 12345; }
    glGetUniformIndices(p, 100, list, index);
    for (int i = 0; i < 100; i++) good += index[i] != 12345 && index[i] != GL_INVALID_INDEX && index[i] == index[i % 70];
    printf("indices.hundred %d %x\n", good, err());
    glGetActiveUniformsiv(p, 100, index, GL_UNIFORM_SIZE, sizes);
    good = 0; for (int i = 0; i < 100; i++) good += sizes[i] == 1;
    printf("actives.hundred %d %x\n", good, err());
    SAY("indices.negative", glGetUniformIndices(p, -1, list, index));
    SAY("actives.negative", glGetActiveUniformsiv(p, -1, index, GL_UNIFORM_SIZE, sizes));
    GLint block[100] = {0}, n = 0; glGetActiveUniformBlockiv(p, 0, GL_UNIFORM_BLOCK_ACTIVE_UNIFORMS, &n);
    glGetActiveUniformBlockiv(p, 0, GL_UNIFORM_BLOCK_ACTIVE_UNIFORM_INDICES, block);
    good = 0; for (int i = 0; i < n; i++) { GLint in = -1; glGetActiveUniformsiv(p, 1, (GLuint *)&block[i], GL_UNIFORM_BLOCK_INDEX, &in); good += in == 0; }
    printf("block.indices %d %d %x\n", n, good, err());

    unsigned few[4] = {0xff00ff00u, 0xff00ff00u, 0xff00ff00u, 0xff00ff00u};
    GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 2, 2, 0, GL_RGBA, GL_UNSIGNED_BYTE, few); printf("image.made %x\n", err());
    SAY("image.larger-than-any", glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 100000, 100000, 0, GL_RGBA, GL_UNSIGNED_BYTE, few));
    SAY("image.negative", glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, -1, 2, 0, GL_RGBA, GL_UNSIGNED_BYTE, few));
    SAY("subimage.larger", glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 16000, 16000, GL_RGBA, GL_UNSIGNED_BYTE, few));
    SAY("subimage.wraps", glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 0x10000, 0x10000, GL_RGBA, GL_UNSIGNED_BYTE, few));

    GLuint b; glGenBuffers(1, &b); glBindBuffer(GL_ARRAY_BUFFER, b);
    glBufferData(GL_ARRAY_BUFFER, 16, few, GL_STATIC_DRAW);
    SAY("subdata.past", glBufferSubData(GL_ARRAY_BUFFER, 8, 16, few));
    SAY("subdata.wraps", glBufferSubData(GL_ARRAY_BUFFER, 0x7ffffff0, 0x7ffffff0, few));
    SAY("subdata.negative", glBufferSubData(GL_ARRAY_BUFFER, -4, 8, few));
    void *m = glMapBufferRange(GL_ARRAY_BUFFER, 0x7ffffff0, 0x7ffffff0, GL_MAP_WRITE_BIT); printf("map.wraps %d %x\n", m != NULL, err());
    GLint samples[4] = {-7, -7, -7, -7};
    SAY("internalformat.negative", glGetInternalformativ(GL_RENDERBUFFER, GL_RGBA8, GL_SAMPLES, -1, samples)); printf("internalformat.unwritten %d\n", samples[0]);
    const char *hole[2] = {"void main() {}", NULL}; GLuint s = glCreateShader(GL_VERTEX_SHADER);
    SAY("source.no-list", glShaderSource(s, 1, NULL, NULL));
    SAY("source.no-text", glShaderSource(s, 2, hole, NULL));
    SAY("source.negative", glShaderSource(s, -1, hole, NULL));
    glClearColor(0, 1, 0, 1); glClear(GL_COLOR_BUFFER_BIT); unsigned px = 0; glReadPixels(1, 1, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &px);
    printf("still-draws %08x %x\n", px, err());
    printf("end\n");
    return 0;
}
