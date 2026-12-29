/* Arrays in the program's memory drawn one after another with other shapes: the buffers behind them are used again,
 * smaller and with another size of element, and no draw may be refused or wrong. */
#include "common.h"
#include "check.h"

static GLuint program(const char *v) {
    const char *f = "precision mediump float; varying vec4 c; void main(){ gl_FragColor = c; }";
    GLuint p = glCreateProgram(), a = glCreateShader(GL_VERTEX_SHADER), b = glCreateShader(GL_FRAGMENT_SHADER);
    glShaderSource(a, 1, &v, 0); glShaderSource(b, 1, &f, 0); glCompileShader(a); glCompileShader(b);
    glAttachShader(p, a); glAttachShader(p, b); glBindAttribLocation(p, 0, "pos"); glBindAttribLocation(p, 1, "a"); glLinkProgram(p);
    return p;
}
static const float quad[] = {-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1};
static float four[16] = {1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1};
static float two[16] = {0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0};
static const unsigned short idx[] = {0, 1, 2, 2, 1, 3};

static void draw(const char *id, GLuint p, int columns, unsigned want) {
    glUseProgram(p);
    glEnableVertexAttribArray(0); glVertexAttribPointer(0, 4, GL_FLOAT, 0, 16, quad);
    if (!columns) { glEnableVertexAttribArray(1); glVertexAttribPointer(1, 4, GL_FLOAT, 0, 16, four); }
    for (int i = 0; i < columns; i++) { glEnableVertexAttribArray(1 + i); glVertexAttribPointer(1 + i, 2, GL_FLOAT, 0, 16, two + 2 * i); }
    glClear(GL_COLOR_BUFFER_BIT);
    glDrawElements(GL_TRIANGLES, 6, GL_UNSIGNED_SHORT, idx);
    unsigned got = 0; glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
    GLenum e = glGetError();
    CHECK(id, !e && got == want, "error %#x pixel %#x", e, got);
    for (int i = 0; i < 3; i++) glDisableVertexAttribArray(i);
}

/* The same with buffers of the program's own, filled anew and smaller before the pointer is set. */
static void buffered(const char *id, GLuint p, int columns, GLuint *b, unsigned want) {
    static const float twoc[6][2] = {{0, 1}, {0, 1}, {0, 1}, {0, 1}};
    glUseProgram(p);
    glBindBuffer(GL_ARRAY_BUFFER, b[0]); glBufferData(GL_ARRAY_BUFFER, sizeof quad, quad, GL_STREAM_DRAW);
    glEnableVertexAttribArray(0); glVertexAttribPointer(0, 4, GL_FLOAT, 0, 16, 0);
    for (int i = 0; i < (columns ? columns : 1); i++) {
        glBindBuffer(GL_ARRAY_BUFFER, b[1 + i]);
        if (columns) glBufferData(GL_ARRAY_BUFFER, 56, two + 2 * i, GL_STREAM_DRAW);
        else glBufferData(GL_ARRAY_BUFFER, sizeof four, four, GL_STREAM_DRAW);
        glEnableVertexAttribArray(1 + i); glVertexAttribPointer(1 + i, columns ? 2 : 4, GL_FLOAT, 0, 16, 0);
    }
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glClear(GL_COLOR_BUFFER_BIT);
    glDrawElements(GL_TRIANGLES, 6, GL_UNSIGNED_SHORT, idx);
    unsigned got = 0; glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
    GLenum e = glGetError();
    CHECK(id, !e && got == want, "error %#x pixel %#x", e, got);
    for (int i = 0; i < 3; i++) glDisableVertexAttribArray(i);
}

int main(void) {
    start(2);
    GLuint vec = program("attribute vec4 pos; attribute vec4 a; varying vec4 c; void main(){ c = a; gl_Position = pos; }");
    GLuint mat = program("attribute vec4 pos; attribute mat2 a; varying vec4 c; void main(){ c = vec4(a[0], a[1].x, 1.0); gl_Position = pos; }");
    draw("stream.vec4", vec, 0, 0xff0000ffu);
    draw("stream.mat2-after-vec4", mat, 2, 0xff00ff00u);
    draw("stream.vec4-after-mat2", vec, 0, 0xff0000ffu);
    draw("stream.mat2-again", mat, 2, 0xff00ff00u);
    GLuint b[3]; glGenBuffers(3, b);
    buffered("stream.buffer.vec4", vec, 0, b, 0xff0000ffu);
    buffered("stream.buffer.mat2-after-vec4", mat, 2, b, 0xff00ff00u);
    buffered("stream.buffer.vec4-after-mat2", vec, 0, b, 0xff0000ffu);
    buffered("stream.buffer.mat2-again", mat, 2, b, 0xff00ff00u);
    printf("end\n");
    return 0;
}
