/* Two threads with a context each of one share group make, fill, map and delete the same buffers, textures and programs:
 * nothing of the library's is read after another thread freed it. Built twice (native.sh): with the compiler's check of
 * memory and with its check of threads. */
#include "native.h"
#include <pthread.h>
#include <stdlib.h>
#include <time.h>

#define NAMES 6
static EGLDisplay d;
static EGLContext first;
static GLuint made[NAMES];
static double seconds (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return (double) t.tv_sec + (double) t.tv_nsec / 1e9; }

static void *work (void *arg) {
  unsigned seed = (unsigned) (uintptr_t) arg;
  EGLContext c = eglCreateContext (d, NULL, first, (EGLint[]) { EGL_CONTEXT_MAJOR_VERSION, 3, EGL_NONE });
  if (!c || !eglMakeCurrent (d, EGL_NO_SURFACE, EGL_NO_SURFACE, c)) return (void *) 1;
  static const uint8_t bytes[4096];
  static const GLenum targets[3] = { GL_ELEMENT_ARRAY_BUFFER, GL_ARRAY_BUFFER, GL_COPY_WRITE_BUFFER };
  const char *names[4] = { "a", "b", "colour", "matrix" };
  for (double end = seconds () + 3; seconds () < end;)
    for (int i = 0; i < 200; i++) {
      GLuint name = made[rand_r (&seed) % NAMES];
      GLenum target = targets[rand_r (&seed) % 3];
      GLsizeiptr size = 1 + rand_r (&seed) % (int) sizeof bytes;
      glBindBuffer (target, name);
      switch (rand_r (&seed) % 9) {
        case 0: glBufferData (target, size, bytes, GL_STATIC_DRAW); break;
        case 1: glBufferSubData (target, 0, size, bytes); break;
        case 2: {
          uint8_t *map = glMapBufferRange (target, 0, size, GL_MAP_WRITE_BIT);
          if (map) memset (map, 3, (size_t) size), glUnmapBuffer (target);
          break;
        }
        case 3: glDeleteBuffers (1, &name); break;
        case 4: glCopyBufferSubData (GL_ARRAY_BUFFER, target, 0, 0, size); break;
        case 5: glGetUniformLocation (name, names[rand_r (&seed) % 4]); break;
        case 6: glLinkProgram (name); glUseProgram (name); break;
        case 7: glBindTexture (GL_TEXTURE_2D, name); if (i & 1) glDeleteTextures (1, &name); break;
        case 8: {
          static const float point[3];
          glVertexAttribPointer (0, 3, GL_FLOAT, 0, 0, point);
          glDrawElements (GL_POINTS, 1 + (GLsizei) size / 8, GL_UNSIGNED_BYTE, NULL);
          break;
        }
      }
    }
  eglMakeCurrent (d, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
  eglDestroyContext (d, c);
  return NULL;
}

int main (void) {
  d = eglGetPlatformDisplay (0x31DD, NULL, NULL);
  assert (eglInitialize (d, NULL, NULL));
  first = context (d, 3, 0);
  assert (first && eglMakeCurrent (d, EGL_NO_SURFACE, EGL_NO_SURFACE, first));
  glGenBuffers (NAMES, made);
  pthread_t t[2];
  void *bad = NULL, *r;
  for (int i = 0; i < 2; i++) pthread_create (&t[i], NULL, work, (void *) (uintptr_t) (i + 1));
  for (int i = 0; i < 2; i++) pthread_join (t[i], &r), bad = r ? r : bad;
  CHECK ("two threads work on the same objects", !bad);
  return failed;
}
