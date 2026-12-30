/* Four threads, each with a context of one share group, making, filling, drawing and deleting objects at once. */
#include <pthread.h>
#include "common.h"
#include "check.h"

#define THREADS 4
#define ROUNDS 150

static const char *vs = "#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";
static const char *fs = "#version 300 es\nprecision mediump float; uniform vec4 c; uniform sampler2D s; out vec4 o; void main() { o = c * texture(s, vec2(0.5)); }";
static pthread_barrier_t go;

static void *work(void *arg) {
    const int me = (int)(intptr_t)arg;
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE}, pa[] = {EGL_WIDTH, 8, EGL_HEIGHT, 8, EGL_NONE};
    EGLContext mine = eglCreateContext(dpy, cfg, ctx, ca);
    EGLSurface s = eglCreatePbufferSurface(dpy, cfg, pa);
    if (!mine || !eglMakeCurrent(dpy, s, s, mine)) return (void *)-1;
    pthread_barrier_wait(&go);
    intptr_t bad = 0;
    for (int i = 0; i < ROUNDS; i++) {
        GLuint buf[8], tex[8];
        glGenBuffers(8, buf);
        glGenTextures(8, tex);
        const float tri[] = {-1, -1, 3, -1, -1, 3};
        unsigned char texel[4] = {255, 255, 255, 255};
        for (int k = 0; k < 8; k++) {
            glBindBuffer(GL_ARRAY_BUFFER, buf[k]);
            glBufferData(GL_ARRAY_BUFFER, sizeof tri, tri, GL_STATIC_DRAW);
            glBindTexture(GL_TEXTURE_2D, tex[k]);
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, texel);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
        }
        GLuint p = glCreateProgram(), v = glCreateShader(GL_VERTEX_SHADER), f = glCreateShader(GL_FRAGMENT_SHADER);
        if (i % 10 == 0) {
            glShaderSource(v, 1, &vs, NULL);
            glShaderSource(f, 1, &fs, NULL);
            glCompileShader(v);
            glCompileShader(f);
            glAttachShader(p, v);
            glAttachShader(p, f);
            glLinkProgram(p);
            glUseProgram(p);
            GLint at = glGetAttribLocation(p, "p"), c = glGetUniformLocation(p, "c");
            glUniform4f(c, me & 1, me >> 1 & 1, 1, 1);
            glVertexAttribPointer(at, 2, GL_FLOAT, GL_FALSE, 0, 0);
            glEnableVertexAttribArray(at);
            glDrawArrays(GL_TRIANGLES, 0, 3);
            unsigned char px[4] = {0};
            glReadPixels(4, 4, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
            if (px[0] != 255 * (me & 1) || px[1] != 255 * (me >> 1 & 1) || px[2] != 255) bad++;
            glDisableVertexAttribArray(at);
        }
        GLint size = 0;
        for (int k = 0; k < 8; k++) {
            glBindBuffer(GL_ARRAY_BUFFER, buf[k]);
            glGetBufferParameteriv(GL_ARRAY_BUFFER, GL_BUFFER_SIZE, &size);
            if (size != sizeof tri || !glIsBuffer(buf[k]) || !glIsTexture(tex[k])) bad++;
        }
        glDeleteProgram(p);
        glDeleteShader(v);
        glDeleteShader(f);
        glDeleteBuffers(8, buf);
        glDeleteTextures(8, tex);
    }
    GLenum e = err();
    if (e) printf("thread %d error %#x\n", me, e);
    eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    eglDestroyContext(dpy, mine);
    eglDestroySurface(dpy, s);
    return (void *)(bad + (e != 0));
}

int main(void) {
    start(3);
    pthread_t t[THREADS];
    pthread_barrier_init(&go, NULL, THREADS);
    for (int k = 0; k < THREADS; k++) pthread_create(&t[k], NULL, work, (void *)(intptr_t)k);
    intptr_t bad = 0;
    for (int k = 0; k < THREADS; k++) {
        void *r = NULL;
        pthread_join(t[k], &r);
        bad += (intptr_t)r;
    }
    CHECK("threads.shared", !bad, "%ld checks failed", (long)bad);
    printf("end\n");
    return 0;
}
