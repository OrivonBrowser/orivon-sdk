/* A program that asks for libEGL and libGLESv2 by dlopen (glad does) finds the static ones: every name is looked up
 * by eglGetProcAddress, which knows all of EGL and OpenGL ES here. */
#include <EGL/egl.h>
#include <string.h>

void *dlopen (const char *name, int flags) {
  (void) flags;
  static int gl;
  return name && (strstr (name, "EGL") || strstr (name, "GLESv")) ? &gl : NULL;
}
void *dlsym (void *handle, const char *name) { return handle ? (void *) eglGetProcAddress (name) : NULL; }
int dlclose (void *handle) { (void) handle; return 0; }
char *dlerror (void) { return "only the OpenGL ES and EGL libraries can be opened"; }
