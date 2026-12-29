/* Asks for OpenGL ES, and says what it was told. */
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <stdio.h>

int main (void) {
  EGLDisplay display = eglGetPlatformDisplay (EGL_PLATFORM_SURFACELESS_MESA, EGL_DEFAULT_DISPLAY, NULL);
  EGLBoolean taken = eglInitialize (display, NULL, NULL);
  printf ("initialize %d error %#x\n", (int) taken, eglGetError ());
  return 0;
}
