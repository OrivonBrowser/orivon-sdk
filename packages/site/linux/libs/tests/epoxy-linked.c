/* libepoxy where EGL and GLES are linked in: every call reaches the function eglGetProcAddress answers. A stand-in library of a
 * few functions says what was asked and called. */
#include <epoxy/egl.h>
#include <epoxy/gl.h>
#include <stdio.h>
#include <string.h>

typedef void (*proc) (void);
static void fake_clear_color (float r, float g, float b, float a) { printf ("glClearColor %.1f %.1f %.1f %.1f\n", r, g, b, a); }
static const unsigned char *fake_get_string (unsigned int name) { return (const unsigned char *) (name == 0x1F02 ? "OpenGL ES 3.0 stand-in" : ""); }
static void *fake_get_current_context (void) { return (void *) 1; }
static void *fake_get_current_display (void) { return (void *) 1; }
static const char *fake_query_string (void *d, int n) { (void) d; return n == 0x3054 ? "1.5" : ""; }
static unsigned int fake_query_context (void *d, void *c, int a, int *v) { (void) d; (void) c; (void) a; *v = 3; return 1; }
static unsigned int fake_query_api (void) { return 0x30A0; }

#undef eglGetProcAddress
proc eglGetProcAddress (const char *name)
{
  if (!strcmp (name, "glClearColor")) return (proc) fake_clear_color;
  if (!strcmp (name, "glGetString")) return (proc) fake_get_string;
  if (!strcmp (name, "eglGetCurrentContext")) return (proc) fake_get_current_context;
  if (!strcmp (name, "eglQueryAPI")) return (proc) fake_query_api;
  if (!strcmp (name, "eglGetCurrentDisplay")) return (proc) fake_get_current_display;
  if (!strcmp (name, "eglQueryContext")) return (proc) fake_query_context;
  if (!strcmp (name, "eglQueryString")) return (proc) fake_query_string;
  return 0;
}

int main (void)
{
  glClearColor (0.5f, 0.0f, 1.0f, 1.0f);
  printf ("version %d\n", epoxy_gl_version ());
  return 0;
}
