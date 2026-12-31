/* Two threads, a context each of one share group. For SECONDS (30) both make, fill, link and delete the objects of the
 * same names, and between that each draws from its own memory and reads its colour back. Mesa 25 itself ends with a
 * segmentation fault here, so the check is that the program lives and each picture is its own. */
#include <pthread.h>
#include <time.h>
#include "common.h"
#include "check.h"

#define NAMES 8
static GLuint buffers[NAMES], textures[NAMES], programs[NAMES];
static pthread_barrier_t go;
static int length = 30;
static double seconds(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }

static GLuint shader(GLenum kind, const char *source) {
    GLuint s = glCreateShader(kind);
    glShaderSource(s, 1, &source, NULL);
    glCompileShader(s);
    return s;
}
static void attach(GLuint p) {
    glAttachShader(p, shader(GL_VERTEX_SHADER, "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }"));
    glAttachShader(p, shader(GL_FRAGMENT_SHADER, "precision mediump float; uniform vec4 c; void main() { gl_FragColor = c; }"));
    glBindAttribLocation(p, 0, "p");
    glLinkProgram(p);
}

static void *work(void *arg) {
    const int me = (int)(intptr_t)arg;
    unsigned seed = me + 1;
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE}, pa[] = {EGL_WIDTH, 8, EGL_HEIGHT, 8, EGL_NONE};
    EGLContext mine = eglCreateContext(dpy, cfg, ctx, ca);
    EGLSurface s = eglCreatePbufferSurface(dpy, cfg, pa);
    if (!mine || !eglMakeCurrent(dpy, s, s, mine)) return (void *)-1;
    GLuint own = glCreateProgram();
    attach(own);
    GLint colour = glGetUniformLocation(own, "c");
    /* Each draws the half the other does not, so that the other's corners show. */
    const float half[2][8] = {{-1, -1, 0, -1, -1, 1, 0, 1}, {0, -1, 1, -1, 0, 1, 1, 1}};
    static const unsigned char bytes[2048];
    intptr_t bad = 0, rounds = 0;
    pthread_barrier_wait(&go);
    for (double end = seconds() + length; seconds() < end; rounds++) {
        for (int i = 0; i < 40; i++) {
            int k = rand_r(&seed) % NAMES;
            glBindBuffer(GL_ARRAY_BUFFER, buffers[k]);
            glBindTexture(GL_TEXTURE_2D, textures[k]);
            switch (rand_r(&seed) % 7) {
                case 0: glBufferData(GL_ARRAY_BUFFER, 1 + rand_r(&seed) % 2048, bytes, GL_STATIC_DRAW); break;
                case 1: { void *m = glMapBufferRange(GL_ARRAY_BUFFER, 0, 1, GL_MAP_WRITE_BIT | GL_MAP_INVALIDATE_BUFFER_BIT); if (m) *(char *)m = 1, glUnmapBuffer(GL_ARRAY_BUFFER); break; }
                case 2: glDeleteBuffers(1, &buffers[k]); break;
                case 3: glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, bytes); break;
                case 4: glDeleteTextures(1, &textures[k]); break;
                case 5: glLinkProgram(programs[k]); glGetUniformLocation(programs[k], "c"); break;
                case 6: glUseProgram(programs[k]); glUniform4f(glGetUniformLocation(programs[k], "c"), 1, 1, 1, 1); break;
            }
        }
        err(); /* names deleted by the other: errors are right */
        glBindBuffer(GL_ARRAY_BUFFER, 0); glBindTexture(GL_TEXTURE_2D, 0);
        glUseProgram(own); glUniform4f(colour, me, !me, 0, 1);
        glClearColor(0, 0, 1, 1); glClear(GL_COLOR_BUFFER_BIT);
        glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, half[me]); glEnableVertexAttribArray(0);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        unsigned px[2] = {0};
        glReadPixels(1, 4, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &px[0]); glReadPixels(6, 4, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &px[1]);
        if (px[me] != (me ? 0xff0000ffu : 0xff00ff00u) || px[!me] != 0xffff0000u) { if (!bad++) printf("thread %d saw %08x %08x\n", me, px[0], px[1]); }
        GLenum e = err(); if (e) { static int said; if (!said++) printf("thread %d error %x\n", me, e); }
    }
    if (rounds < 20) printf("thread %d: only %ld rounds\n", me, (long)rounds);
    eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    return (void *)bad;
}

int main(int argc, char **argv) {
    if (argc > 1) length = atoi(argv[1]);
    start(3);
    glGenBuffers(NAMES, buffers); glGenTextures(NAMES, textures);
    for (int i = 0; i < NAMES; i++) attach(programs[i] = glCreateProgram());
    glFinish();
    pthread_t t[2];
    pthread_barrier_init(&go, NULL, 2);
    for (int k = 0; k < 2; k++) pthread_create(&t[k], NULL, work, (void *)(intptr_t)k);
    intptr_t bad = 0;
    for (int k = 0; k < 2; k++) { void *r = NULL; pthread_join(t[k], &r); bad += (intptr_t)r; }
    CHECK("threads.same-objects", !bad, "%ld pictures were wrong", (long)bad);
    printf("end\n");
    return 0;
}
