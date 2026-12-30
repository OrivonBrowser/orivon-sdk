/* GTK with GDK_DEBUG=opengl asks for the display's device without looking for the extension, and epoxy ends a program
 * that calls a query where EGL_EXT_device_query is not offered. One ok/not ok line a check; Mesa answers the same. */
#include <stdio.h>
#include <string.h>
#include <EGL/egl.h>
#include <EGL/eglext.h>

static void check (const char *id, int ok) { printf ("%s %s\n", ok ? "ok" : "not ok", id); }

int main (void) {
  PFNEGLQUERYDISPLAYATTRIBEXTPROC attrib = (void *) eglGetProcAddress ("eglQueryDisplayAttribEXT");
  PFNEGLQUERYDEVICESTRINGEXTPROC string = (void *) eglGetProcAddress ("eglQueryDeviceStringEXT");
  const char *client = eglQueryString (EGL_NO_DISPLAY, EGL_EXTENSIONS);
  check ("egl:device-offered", client && (strstr (client, "EGL_EXT_device_query") || strstr (client, "EGL_EXT_device_base")));
  check ("egl:device-procs", attrib && string);
  EGLDisplay dpy = eglGetDisplay (EGL_DEFAULT_DISPLAY);
  check ("egl:device-initialize", eglInitialize (dpy, NULL, NULL));
  if (attrib && string) {
    EGLAttrib value = 0;
    check ("egl:device-query", attrib (dpy, EGL_DEVICE_EXT, &value) && value != 0);
    check ("egl:device-extensions", string ((EGLDeviceEXT) value, EGL_EXTENSIONS) != NULL);
    check ("egl:device-bad-name", !string ((EGLDeviceEXT) value, EGL_VENDOR + 100) && eglGetError () != EGL_SUCCESS);
    check ("egl:device-bad-display", !attrib (EGL_NO_DISPLAY, EGL_DEVICE_EXT, &value) && eglGetError () == EGL_BAD_DISPLAY);
    check ("egl:device-bad-attribute", !attrib (dpy, EGL_WIDTH, &value) && eglGetError () == EGL_BAD_ATTRIBUTE);
  }
  puts ("end");
  return 0;
}
