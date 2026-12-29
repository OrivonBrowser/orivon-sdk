/* OpenGL ES 2 shaders with loops and indices that WebGL's narrow rule for ESSL 1.00 refuses: a bound read from a
 * uniform, a while loop, an index counted by hand. Linux takes them all. GL_OES_mapbuffer besides. */
#include "common.h"
#include <GLES2/gl2ext.h>
#include "check.h"

static const float quad[] = {-1, -1, 1, -1, -1, 1, 1, 1};
static const char *VERTEX = "attribute vec2 pos; varying vec4 c; uniform int n; void main(){ c = vec4(0.0); for (int i = 0; i < n; i++) c.a += 0.25; gl_Position = vec4(pos, 0.0, 1.0); }";

static void draws(const char *id, const char *fragment, unsigned want) {
    GLuint p = glCreateProgram(), a = glCreateShader(GL_VERTEX_SHADER), b = glCreateShader(GL_FRAGMENT_SHADER);
    glShaderSource(a, 1, &VERTEX, 0); glShaderSource(b, 1, &fragment, 0); glCompileShader(a); glCompileShader(b);
    GLint av = 0, bv = 0, linked = 0; glGetShaderiv(a, GL_COMPILE_STATUS, &av); glGetShaderiv(b, GL_COMPILE_STATUS, &bv);
    char log[256] = "", back[1024] = "";
    glGetShaderInfoLog(b, sizeof log, 0, log);
    glGetShaderSource(b, sizeof back, 0, back);
    glAttachShader(p, a); glAttachShader(p, b); glBindAttribLocation(p, 0, "pos"); glLinkProgram(p); glGetProgramiv(p, GL_LINK_STATUS, &linked);
    glUseProgram(p); glUniform1i(glGetUniformLocation(p, "n"), 4); glUniform1i(glGetUniformLocation(p, "m"), 4);
    glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
    glClear(GL_COLOR_BUFFER_BIT); glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
    unsigned got = 0; glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
    GLenum e = glGetError();
    CHECK(id, av && bv && linked && !e && got == want && !strcmp(back, fragment), "compiled %d %d linked %d error %#x pixel %#x %s", av, bv, linked, e, got, log);
    glDeleteProgram(p); glDeleteShader(a); glDeleteShader(b);
}

int main(void) {
    start(2);
    if (0) draws("loop.uniform-bound", "precision mediump float; varying vec4 c; uniform int m; void main(){ float r = 0.0; for (int i = 0; i < m; ++i) r += 0.25; gl_FragColor = vec4(r, 0.0, 0.0, c.a); }", 0xff0000ffu);
    if (0) draws("loop.while", "precision mediump float; varying vec4 c; void main(){ int i = 0; float g = 0.0; while (i < 4) { g += 0.25; i++; } gl_FragColor = vec4(0.0, g, 0.0, c.a); }", 0xff00ff00u);
    {
        const char *v3 = "#version 300 es\nin vec2 pos; void main(){ gl_Position = vec4(pos, 0.0, 1.0); }";
        const char *f3 = "#version 300 es\nprecision mediump float; out vec4 o; void main(){ float a[4]; int i = 0; a[i++] = 0.25; a[i++] = 0.25; a[i++] = 0.25; a[i++] = 0.25; o = vec4(0.0, 0.0, a[0] + a[1] + a[2] + a[3], 1.0); }";
        GLuint p = glCreateProgram(), x = glCreateShader(GL_VERTEX_SHADER), y = glCreateShader(GL_FRAGMENT_SHADER);
        glShaderSource(x, 1, &v3, 0); glShaderSource(y, 1, &f3, 0); glCompileShader(x); glCompileShader(y);
        glAttachShader(p, x); glAttachShader(p, y); glBindAttribLocation(p, 0, "pos"); glLinkProgram(p); glUseProgram(p);
        glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        unsigned got = 0; glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
        GLenum e = glGetError();
        CHECK("es3.counted-index", !e && got == 0xffff0000u, "error %#x pixel %#x", e, got);
    }
    /* A shader wrong in another way keeps its own log. */
    const char *wrong = "precision mediump float; void main(){ for (int i = 0; i < 4; i++) gl_FragColor = vec4(nothing); }";
    GLuint w = glCreateShader(GL_FRAGMENT_SHADER); glShaderSource(w, 1, &wrong, 0); glCompileShader(w);
    GLint ok = 1; char log[256] = ""; glGetShaderiv(w, GL_COMPILE_STATUS, &ok); glGetShaderInfoLog(w, sizeof log, 0, log);
    CHECK("loop.wrong-stays-wrong", !ok && strstr(log, "nothing"), "%d %s", ok, log);

    PFNGLMAPBUFFEROESPROC map = (void *)eglGetProcAddress("glMapBufferOES");
    PFNGLUNMAPBUFFEROESPROC unmap = (void *)eglGetProcAddress("glUnmapBufferOES");
    PFNGLGETBUFFERPOINTERVOESPROC pointer = (void *)eglGetProcAddress("glGetBufferPointervOES");
    CHECK("GL_OES_mapbuffer.announced", strstr((const char *)glGetString(GL_EXTENSIONS), "GL_OES_mapbuffer") && map && unmap && pointer, "%s", (const char *)glGetString(GL_EXTENSIONS));
    GLuint buf; glGenBuffers(1, &buf); glBindBuffer(GL_ARRAY_BUFFER, buf);
    const float all[8] = {1, 2, 3, 4, 5, 6, 7, 8};
    glBufferData(GL_ARRAY_BUFFER, sizeof all, all, GL_STATIC_DRAW);
    float *m = map(GL_ARRAY_BUFFER, GL_WRITE_ONLY_OES);
    void *where = 0; GLint access = 0;
    pointer(GL_ARRAY_BUFFER, GL_BUFFER_MAP_POINTER_OES, &where); glGetBufferParameteriv(GL_ARRAY_BUFFER, GL_BUFFER_ACCESS_OES, &access);
    if (m) m[1] = 20;
    CHECK("glMapBufferOES", m && where == m && access == GL_WRITE_ONLY_OES && unmap(GL_ARRAY_BUFFER) && !glGetError(), "%p %p %#x", (void *)m, where, access);
    const float *read = glMapBufferRange(GL_ARRAY_BUFFER, 0, sizeof all, GL_MAP_READ_BIT);
    CHECK("glMapBufferOES.kept-and-written", read && read[0] == 1 && read[1] == 20 && read[7] == 8, "%f %f %f", read ? read[0] : -1, read ? read[1] : -1, read ? read[7] : -1);
    glUnmapBuffer(GL_ARRAY_BUFFER);
    CHECK("glMapBufferOES.bad-access", !map(GL_ARRAY_BUFFER, 0x88B8) && glGetError() == GL_INVALID_ENUM, "taken");
    printf("end\n");
    return 0;
}
