/* Displays, and what EGL says of itself. */
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
#include "egl.h"

__thread EGLint orivon_egl_error = EGL_SUCCESS;
__thread struct orivon_display *orivon_egl_display;

/* A program has one for each Wayland connection it starts EGL on. They are never freed, as EGL has it; one past these takes
 * the place of the one ended longest ago. */
#define DISPLAYS 1024
static struct orivon_display displays[DISPLAYS];
static const void *natives[DISPLAYS];
static uint32_t ended_at[DISPLAYS], ends;
static int used;

EGLBoolean orivon_egl_fail (EGLint error) {
  orivon_egl_error = error;
  return EGL_FALSE;
}

struct orivon_display *orivon_egl_check (EGLDisplay dpy) {
  struct orivon_display *d = dpy;
  orivon_egl_error = EGL_SUCCESS;
  if (d < displays || d >= displays + used) { orivon_egl_fail (EGL_BAD_DISPLAY); return NULL; }
  if (!d->initialized) { orivon_egl_fail (EGL_NOT_INITIALIZED); return NULL; }
  return d;
}

static pthread_mutex_t handles = PTHREAD_MUTEX_INITIALIZER;
void orivon_egl_add (struct orivon_handles *list, struct orivon_handle *h, const void *object) {
  pthread_mutex_lock (&handles);
  h->object = object, h->next = list->first, list->first = h;
  pthread_mutex_unlock (&handles);
}
void orivon_egl_remove (struct orivon_handles *list, struct orivon_handle *h) {
  pthread_mutex_lock (&handles);
  for (struct orivon_handle **p = &list->first; *p; p = &(*p)->next)
    if (*p == h) { *p = h->next; break; }
  pthread_mutex_unlock (&handles);
}
int orivon_egl_known (struct orivon_handles *list, const void *object) {
  pthread_mutex_lock (&handles);
  struct orivon_handle *h = list->first;
  while (h && h->object != object) h = h->next;
  pthread_mutex_unlock (&handles);
  return h != NULL;
}

static EGLDisplay display_for (const void *native, int surfaceless) {
  orivon_egl_error = EGL_SUCCESS;
  pthread_mutex_lock (&handles);
  int at = -1;
  for (int i = 0; i < used && at < 0; i++)
    if (natives[i] == native && displays[i].surfaceless == surfaceless) at = i;
  if (at < 0) {
    if (used < DISPLAYS) at = used++;
    else
      for (int i = 0; i < DISPLAYS; i++)
        if (!displays[i].initialized && displays[i].terminated && (at < 0 || ended_at[i] < ended_at[at])) at = i;
    if (at >= 0) natives[at] = native, displays[at] = (struct orivon_display) { .surfaceless = surfaceless, .wl = (struct wl_display *) native };
  }
  pthread_mutex_unlock (&handles);
  return at < 0 ? EGL_NO_DISPLAY : &displays[at];
}

EGLAPI EGLDisplay EGLAPIENTRY eglGetDisplay (EGLNativeDisplayType native) { return display_for ((const void *) native, 0); }

static EGLDisplay platform (EGLenum p, void *native) {
  if (p == EGL_PLATFORM_WAYLAND_KHR) return display_for (native, 0);
  if (p == 0x31DD /* EGL_PLATFORM_SURFACELESS_MESA */) return display_for (NULL, 1);
  orivon_egl_fail (EGL_BAD_PARAMETER);
  return EGL_NO_DISPLAY;
}
EGLAPI EGLDisplay EGLAPIENTRY eglGetPlatformDisplay (EGLenum p, void *native, const EGLAttrib *attribs) { (void) attribs; return platform (p, native); }
EGLAPI EGLDisplay EGLAPIENTRY eglGetPlatformDisplayEXT (EGLenum p, void *native, const EGLint *attribs) { (void) attribs; return platform (p, native); }

EGLAPI EGLBoolean EGLAPIENTRY eglInitialize (EGLDisplay dpy, EGLint *major, EGLint *minor) {
  struct orivon_display *d = dpy;
  orivon_egl_error = EGL_SUCCESS;
  if (d < displays || d >= displays + used) return orivon_egl_fail (EGL_BAD_DISPLAY);
  if (!d->initialized) {
    if (!orivon_gl_connect ()) return orivon_egl_fail (EGL_NOT_INITIALIZED);
    d->initialized = 1;
  }
  if (major) *major = 1;
  if (minor) *minor = 5;
  return EGL_TRUE;
}

EGLAPI EGLBoolean EGLAPIENTRY eglTerminate (EGLDisplay dpy) {
  struct orivon_display *d = dpy;
  if (d < displays || d >= displays + used) return orivon_egl_fail (EGL_BAD_DISPLAY);
  orivon_egl_let_windows_go (d);
  orivon_wayland_close (d);
  d->initialized = 0, d->terminated++;
  ended_at[d - displays] = __atomic_add_fetch (&ends, 1, __ATOMIC_RELAXED);
  orivon_egl_error = EGL_SUCCESS;
  return EGL_TRUE;
}

#define CLIENT_EXTENSIONS "EGL_EXT_client_extensions EGL_EXT_platform_base EGL_KHR_platform_wayland EGL_EXT_platform_wayland EGL_MESA_platform_surfaceless EGL_KHR_client_get_all_proc_addresses EGL_EXT_device_query"
EGLAPI const char *EGLAPIENTRY eglQueryString (EGLDisplay dpy, EGLint name) {
  if (dpy == EGL_NO_DISPLAY) {
    orivon_egl_error = EGL_SUCCESS;
    if (name == EGL_EXTENSIONS) return CLIENT_EXTENSIONS;
    if (name == EGL_VERSION) return "1.5 Orivon";
    orivon_egl_fail (EGL_BAD_DISPLAY);
    return NULL;
  }
  if (!orivon_egl_check (dpy)) return NULL;
  switch (name) {
    case EGL_CLIENT_APIS: return "OpenGL_ES";
    case EGL_VENDOR: return "Orivon";
    case EGL_VERSION: return "1.5 Orivon";
    case EGL_EXTENSIONS:
      return "EGL_KHR_get_all_proc_addresses EGL_KHR_create_context EGL_KHR_surfaceless_context EGL_KHR_no_config_context EGL_KHR_image EGL_KHR_image_base EGL_KHR_gl_texture_2D_image EGL_KHR_fence_sync EGL_KHR_wait_sync EGL_KHR_swap_buffers_with_damage EGL_EXT_swap_buffers_with_damage";
    default: orivon_egl_fail (EGL_BAD_PARAMETER); return NULL;
  }
}

EGLAPI EGLint EGLAPIENTRY eglGetError (void) {
  EGLint e = orivon_egl_error;
  orivon_egl_error = EGL_SUCCESS;
  return e;
}
static __thread EGLenum bound_api = EGL_OPENGL_ES_API;
EGLAPI EGLBoolean EGLAPIENTRY eglBindAPI (EGLenum api) {
  orivon_egl_error = EGL_SUCCESS;
#ifdef ORIVON_DESKTOP_GL
  if (api == EGL_OPENGL_API || api == EGL_OPENGL_ES_API) { bound_api = api; return EGL_TRUE; }
  return orivon_egl_fail (EGL_BAD_PARAMETER);
#else
  return api == EGL_OPENGL_ES_API ? EGL_TRUE : orivon_egl_fail (EGL_BAD_PARAMETER);
#endif
}
EGLAPI EGLenum EGLAPIENTRY eglQueryAPI (void) { return bound_api; }
EGLAPI EGLBoolean EGLAPIENTRY eglWaitClient (void) { glFinish (); return EGL_TRUE; }
EGLAPI EGLBoolean EGLAPIENTRY eglWaitGL (void) { glFinish (); return EGL_TRUE; }
EGLAPI EGLBoolean EGLAPIENTRY eglWaitNative (EGLint engine) { (void) engine; return EGL_TRUE; }
