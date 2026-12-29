/* What the library keeps in the program's own memory: a write past it is found by the compiler's checker. */
#include "native.h"

int main (void) {
  EGLDisplay d = eglGetPlatformDisplay (0x31DD, NULL, NULL);
  assert (eglInitialize (d, NULL, NULL));
  CHECK ("OpenGL ES 3.2 is refused, for 3.0 is what there is", context (d, 3, 2) == EGL_NO_CONTEXT && eglGetError () == EGL_BAD_MATCH);
  EGLContext c = context (d, 3, 0);
  assert (c && eglMakeCurrent (d, EGL_NO_SURFACE, EGL_NO_SURFACE, c));

  static uint8_t bytes[4096];
  memset (bytes, 7, sizeof bytes);
  GLuint b[2];
  glGenBuffers (2, b);
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, b[0]);
  glBufferData (GL_ELEMENT_ARRAY_BUFFER, 16, NULL, GL_STATIC_DRAW);
  /* The same buffer made larger through another target, then written past where it ended. */
  glBindBuffer (GL_COPY_WRITE_BUFFER, b[0]);
  glBufferData (GL_COPY_WRITE_BUFFER, sizeof bytes, NULL, GL_STATIC_DRAW);
  glBufferSubData (GL_COPY_WRITE_BUFFER, 0, sizeof bytes, bytes);
  uint8_t *map = glMapBufferRange (GL_ELEMENT_ARRAY_BUFFER, 4000, 96, GL_MAP_READ_BIT);
  CHECK ("an element buffer made larger through another target holds what is written", map && map[95] == 7);
  glUnmapBuffer (GL_ELEMENT_ARRAY_BUFFER);

  memset (bytes, 9, sizeof bytes);
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, b[1]);
  glBufferData (GL_ELEMENT_ARRAY_BUFFER, 64, bytes, GL_STATIC_DRAW);
  glCopyBufferSubData (GL_ELEMENT_ARRAY_BUFFER, GL_COPY_WRITE_BUFFER, 0, 8, 64);
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, b[0]);
  map = glMapBufferRange (GL_ELEMENT_ARRAY_BUFFER, 0, 80, GL_MAP_READ_BIT);
  CHECK ("and what the card copies into it", map && map[7] == 7 && map[8] == 9 && map[71] == 9 && map[72] == 7);
  return failed;
}
