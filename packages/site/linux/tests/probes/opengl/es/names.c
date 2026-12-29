/* Names a program chose itself make objects at their first bind; a disabled integer attribute never set draws, or WebGL refuses the draw (docs/opengl.md). */
#include "common.h"
#include "check.h"

int main(void) {
    start(3);
    glBindBuffer(GL_ARRAY_BUFFER, 70001);
    CHECK("names.buffer", err() == 0 && glIsBuffer(70001), "not a buffer");
    glBindTexture(GL_TEXTURE_2D, 70002);
    CHECK("names.texture", err() == 0 && glIsTexture(70002), "not a texture");
    glBindFramebuffer(GL_FRAMEBUFFER, 70003);
    CHECK("names.framebuffer", err() == 0 && glIsFramebuffer(70003), "not a framebuffer");
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    glBindRenderbuffer(GL_RENDERBUFFER, 70004);
    CHECK("names.renderbuffer", err() == 0 && glIsRenderbuffer(70004), "not a renderbuffer");
    GLuint s = 0, t = 0, q = 0, a = 0;
    glGenSamplers(1, &s);
    CHECK("names.sampler", glIsSampler(s), "a generated sampler is one at once");
    glGenTextures(1, &t);
    CHECK("names.texture-unbound", !glIsTexture(t), "a texture before its first bind");
    glGenVertexArrays(1, &a);
    CHECK("names.vertex-array-unbound", !glIsVertexArray(a), "a vertex array before its first bind");
    glGenQueries(1, &q);
    CHECK("names.query-unused", !glIsQuery(q), "a query before its first use");

    const char *vs = "#version 300 es\nin ivec4 i; in uvec4 u; flat out int v; void main() { v = i.x + int(u.x); gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }";
    const char *fs = "#version 300 es\nprecision mediump float; flat in int v; out vec4 o; void main() { o = vec4(0.0, v > -1000000000 ? 1.0 : 0.5, 0.0, 1.0); }";
    GLuint p = glCreateProgram(), v = glCreateShader(GL_VERTEX_SHADER), f = glCreateShader(GL_FRAGMENT_SHADER);
    glShaderSource(v, 1, &vs, NULL);
    glShaderSource(f, 1, &fs, NULL);
    glCompileShader(v);
    glCompileShader(f);
    glAttachShader(p, v);
    glAttachShader(p, f);
    glLinkProgram(p);
    glUseProgram(p);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glViewport(0, 0, 8, 8);
    glDrawArrays(GL_TRIANGLES, 0, 3);
    GLenum e = err();
    unsigned char px[4] = {0};
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("names.integer-attribute-never-set", e == GL_INVALID_OPERATION || (e == 0 && px[1] > 100), "error %#x green %d", e, px[1]);
    printf("end\n");
    return 0;
}
