/* glClear while an integer colour buffer is drawn to: depth, stencil and the other colour buffers are cleared, with no error. */
#include "common.h"
#include "check.h"

int main(void) {
    start(3);
    GLuint fb, rb[3];
    glGenFramebuffers(1, &fb);
    glGenRenderbuffers(3, rb);
    const GLenum format[3] = {GL_RGBA8, GL_RGBA8UI, GL_DEPTH24_STENCIL8}, at[3] = {GL_COLOR_ATTACHMENT0, GL_COLOR_ATTACHMENT1, GL_DEPTH_STENCIL_ATTACHMENT};
    glBindFramebuffer(GL_FRAMEBUFFER, fb);
    for (int i = 0; i < 3; i++) {
        glBindRenderbuffer(GL_RENDERBUFFER, rb[i]);
        glRenderbufferStorage(GL_RENDERBUFFER, format[i], 8, 8);
        glFramebufferRenderbuffer(GL_FRAMEBUFFER, at[i], GL_RENDERBUFFER, rb[i]);
    }
    const GLenum both[2] = {GL_COLOR_ATTACHMENT0, GL_COLOR_ATTACHMENT1};
    glDrawBuffers(2, both);
    CHECK("intclear.complete", glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE, "incomplete");
    GLenum e = err();
    CHECK("intclear.setup", e == GL_NO_ERROR, "error %#x", e);
    glClearColor(0, 1, 0, 1);
    glClearDepthf(0.5f);
    glClearStencil(5);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
    e = err();
    CHECK("intclear.no-error", e == GL_NO_ERROR, "error %#x", e);
    unsigned char px[4] = {0};
    glReadBuffer(GL_COLOR_ATTACHMENT0);
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("intclear.other-buffer", px[0] == 0 && px[1] == 255 && px[3] == 255, "%d %d %d %d", px[0], px[1], px[2], px[3]);
    /* Depth and stencil are seen through tests: only a fragment behind 0.5 with stencil 5 is drawn. */
    const char *vs = "#version 300 es\nuniform float z; void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, z, 1.0); }";
    const char *fs = "#version 300 es\nprecision mediump float; layout(location = 0) out vec4 a; layout(location = 1) out highp uvec4 b; void main() { a = vec4(1.0, 0.0, 0.0, 1.0); b = uvec4(1u); }";
    GLuint p = glCreateProgram(), v = glCreateShader(GL_VERTEX_SHADER), f = glCreateShader(GL_FRAGMENT_SHADER);
    glShaderSource(v, 1, &vs, NULL);
    glShaderSource(f, 1, &fs, NULL);
    glCompileShader(v);
    glCompileShader(f);
    glAttachShader(p, v);
    glAttachShader(p, f);
    glLinkProgram(p);
    glUseProgram(p);
    glViewport(0, 0, 8, 8);
    glEnable(GL_DEPTH_TEST);
    glEnable(GL_STENCIL_TEST);
    glStencilFunc(GL_EQUAL, 5, 0xff);
    GLint z = glGetUniformLocation(p, "z");
    glUniform1f(z, 0.2f); /* window depth 0.6: behind 0.5 */
    glDrawArrays(GL_TRIANGLES, 0, 3);
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("intclear.depth", px[1] == 255 && px[0] == 0, "a fragment behind the cleared depth was drawn");
    glUniform1f(z, -0.2f);
    glDrawArrays(GL_TRIANGLES, 0, 3);
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
    CHECK("intclear.stencil", px[0] == 255, "stencil 5 was not there");
    e = err();
    CHECK("intclear.draws", e == GL_NO_ERROR, "error %#x", e);
    printf("end\n");
    return 0;
}
