/* Surfaces. */
#include <stdlib.h>
#include <wayland-egl-backend.h>
#include "egl.h"

static uint32_t ids = 1;
static uint32_t frames;
static struct orivon_handles surfaces;

struct orivon_surface *orivon_egl_surface (EGLSurface surface) {
  struct orivon_surface *s = surface;
  if (orivon_egl_known (&surfaces, surface) && !s->destroyed) return s;
  orivon_egl_fail (EGL_BAD_SURFACE);
  return NULL;
}
void orivon_egl_forget_surface (struct orivon_surface *s) { orivon_egl_remove (&surfaces, &s->handle); }

void orivon_egl_size (struct orivon_surface *s) {
  uint32_t *w = orivon_gl_record_plain (OP_SurfaceSize, 0, 16);
  if (w) w[0] = s->id, w[1] = (uint32_t) s->width, w[2] = (uint32_t) s->height, w[3] = s->window != NULL, orivon_gl_end ();
}

/* The first draw or read of a window's frame: as on Mesa, a resize asked before it holds for that frame. */
static void first_draw (void) {
  struct orivon_surface *s = orivon_egl_draw;
  if (!s || !s->window || s->destroyed || s->drawn) return;
  s->drawn = 1;
  int width, height;
  orivon_wayland_size (s->window, &width, &height);
  if (width == s->width && height == s->height) return;
  s->width = width, s->height = height;
  orivon_egl_size (s);
}

/* As on Mesa, the window holds its surface, and says when the program destroys it: nothing is written into it after. */
static void window_gone (void *surface) { ((struct orivon_surface *) surface)->window = NULL; } /* a swap then shows nothing */
static void let_go (struct orivon_surface *s) {
  if (s->window && s->window->driver_private == s) s->window->driver_private = NULL, s->window->destroy_window_callback = NULL;
}
void orivon_egl_let_windows_go (const struct orivon_display *d) {
  for (struct orivon_handle *h = surfaces.first; h; h = h->next) {
    struct orivon_surface *s = (struct orivon_surface *) h->object;
    if (s->display == d) let_go (s);
  }
}

static struct orivon_surface *surface (struct orivon_display *d, EGLConfig config) {
  const struct orivon_config *c = config;
  if (c < orivon_configs || c >= orivon_configs + ORIVON_CONFIGS) { orivon_egl_fail (EGL_BAD_CONFIG); return NULL; }
  struct orivon_surface *s = calloc (1, sizeof *s);
  if (!s) { orivon_egl_fail (EGL_BAD_ALLOC); return NULL; }
  s->id = __atomic_fetch_add (&ids, 1, __ATOMIC_RELAXED), s->display = d, s->config = c, s->interval = 1;
  return s;
}

static EGLSurface window_surface (EGLDisplay dpy, EGLConfig config, struct wl_egl_window *window) {
  struct orivon_display *d = orivon_egl_check (dpy);
  if (!d) return EGL_NO_SURFACE;
  if (!window || d->surfaceless) { orivon_egl_fail (EGL_BAD_NATIVE_WINDOW); return EGL_NO_SURFACE; }
  /* A window has one surface. */
  if (window->driver_private) { orivon_egl_fail (EGL_BAD_ALLOC); return EGL_NO_SURFACE; }
  if (orivon_wayland_open (d) != 0) { orivon_egl_fail (EGL_BAD_ALLOC); return EGL_NO_SURFACE; }
  struct orivon_surface *s = surface (d, config);
  if (!s) return EGL_NO_SURFACE;
  s->window = window;
  orivon_gl_first_draw = first_draw;
  window->driver_private = s;
  window->destroy_window_callback = window_gone;
  orivon_wayland_size (window, &s->width, &s->height);
  orivon_egl_add (&surfaces, &s->handle, s);
  return s;
}
EGLAPI EGLSurface EGLAPIENTRY eglCreateWindowSurface (EGLDisplay dpy, EGLConfig config, EGLNativeWindowType window, const EGLint *attribs) {
  (void) attribs;
  return window_surface (dpy, config, (struct wl_egl_window *) window);
}
EGLAPI EGLSurface EGLAPIENTRY eglCreatePlatformWindowSurface (EGLDisplay dpy, EGLConfig config, void *window, const EGLAttrib *attribs) {
  (void) attribs;
  return window_surface (dpy, config, window);
}
EGLAPI EGLSurface EGLAPIENTRY eglCreatePlatformWindowSurfaceEXT (EGLDisplay dpy, EGLConfig config, void *window, const EGLint *attribs) {
  (void) attribs;
  return window_surface (dpy, config, window);
}

EGLAPI EGLSurface EGLAPIENTRY eglCreatePbufferSurface (EGLDisplay dpy, EGLConfig config, const EGLint *attribs) {
  struct orivon_display *d = orivon_egl_check (dpy);
  if (!d) return EGL_NO_SURFACE;
  struct orivon_surface *s = surface (d, config);
  if (!s) return EGL_NO_SURFACE;
  EGLint bad = 0;
  for (const EGLint *a = attribs; a && *a != EGL_NONE && !bad; a += 2)
    switch (a[0]) {
      case EGL_WIDTH: s->width = a[1]; break;
      case EGL_HEIGHT: s->height = a[1]; break;
      case EGL_LARGEST_PBUFFER: case EGL_MIPMAP_TEXTURE: case EGL_GL_COLORSPACE: break;
      /* No config here binds a pbuffer to a texture, or draws for OpenVG. */
      case EGL_TEXTURE_FORMAT: case EGL_TEXTURE_TARGET: if (a[1] != EGL_NO_TEXTURE) bad = EGL_BAD_MATCH; break;
      case EGL_VG_ALPHA_FORMAT: if (a[1] != EGL_VG_ALPHA_FORMAT_NONPRE) bad = EGL_BAD_MATCH; break;
      case EGL_VG_COLORSPACE: if (a[1] != EGL_VG_COLORSPACE_sRGB) bad = EGL_BAD_MATCH; break;
      default: bad = EGL_BAD_ATTRIBUTE;
    }
  if (bad) {
    free (s);
    orivon_egl_fail (bad);
    return EGL_NO_SURFACE;
  }
  if (s->width < 0 || s->height < 0 || s->width > 4096 || s->height > 4096) {
    EGLint why = s->width < 0 || s->height < 0 ? EGL_BAD_PARAMETER : EGL_BAD_ALLOC;
    free (s);
    orivon_egl_fail (why);
    return EGL_NO_SURFACE;
  }
  orivon_egl_add (&surfaces, &s->handle, s);
  return s;
}
EGLAPI EGLSurface EGLAPIENTRY eglCreatePixmapSurface (EGLDisplay dpy, EGLConfig config, EGLNativePixmapType pixmap, const EGLint *attribs) {
  (void) pixmap, (void) attribs;
  const struct orivon_config *c = config;
  if (orivon_egl_check (dpy)) orivon_egl_fail (c < orivon_configs || c >= orivon_configs + ORIVON_CONFIGS ? EGL_BAD_CONFIG : EGL_BAD_NATIVE_PIXMAP);
  return EGL_NO_SURFACE;
}
EGLAPI EGLSurface EGLAPIENTRY eglCreatePlatformPixmapSurfaceEXT (EGLDisplay dpy, EGLConfig config, void *pixmap, const EGLint *attribs) {
  (void) attribs;
  return eglCreatePixmapSurface (dpy, config, (EGLNativePixmapType) pixmap, NULL);
}
EGLAPI EGLSurface EGLAPIENTRY eglCreatePlatformPixmapSurface (EGLDisplay dpy, EGLConfig config, void *pixmap, const EGLAttrib *attribs) {
  (void) attribs;
  return eglCreatePixmapSurface (dpy, config, (EGLNativePixmapType) pixmap, NULL);
}
EGLAPI EGLSurface EGLAPIENTRY eglCreatePbufferFromClientBuffer (EGLDisplay dpy, EGLenum type, EGLClientBuffer buffer, EGLConfig config, const EGLint *attribs) {
  (void) type, (void) buffer, (void) config, (void) attribs;
  if (orivon_egl_check (dpy)) orivon_egl_fail (EGL_BAD_PARAMETER);
  return EGL_NO_SURFACE;
}

EGLAPI EGLBoolean EGLAPIENTRY eglDestroySurface (EGLDisplay dpy, EGLSurface surf) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  struct orivon_surface *s = orivon_egl_surface (surf);
  if (!s) return EGL_FALSE;
  s->destroyed = 1;
  let_go (s);
  if (!s->current) orivon_wayland_drop (s);
  return EGL_TRUE;
}

EGLAPI EGLBoolean EGLAPIENTRY eglQuerySurface (EGLDisplay dpy, EGLSurface surf, EGLint name, EGLint *value) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  struct orivon_surface *s = orivon_egl_surface (surf);
  if (!s) return EGL_FALSE;
  switch (name) {
    case EGL_WIDTH: *value = s->width; break;
    case EGL_HEIGHT: *value = s->height; break;
    case EGL_CONFIG_ID: *value = s->config->id; break;
    case EGL_SWAP_BEHAVIOR: *value = EGL_BUFFER_DESTROYED; break;
    case EGL_RENDER_BUFFER: *value = EGL_BACK_BUFFER; break;
    case EGL_TEXTURE_FORMAT: case EGL_TEXTURE_TARGET: if (!s->window) *value = EGL_NO_TEXTURE; break;
    case EGL_GL_COLORSPACE: *value = EGL_GL_COLORSPACE_LINEAR; break;
    case EGL_VG_COLORSPACE: *value = EGL_VG_COLORSPACE_sRGB; break;
    case EGL_VG_ALPHA_FORMAT: *value = EGL_VG_ALPHA_FORMAT_NONPRE; break;
    /* A window's are not written. */
    case EGL_MIPMAP_TEXTURE: case EGL_MIPMAP_LEVEL: case EGL_LARGEST_PBUFFER: if (!s->window) *value = 0; break;
    case EGL_MULTISAMPLE_RESOLVE: *value = EGL_MULTISAMPLE_RESOLVE_DEFAULT; break;
    case EGL_HORIZONTAL_RESOLUTION: case EGL_VERTICAL_RESOLUTION: case EGL_PIXEL_ASPECT_RATIO: *value = EGL_UNKNOWN; break;
    default: return orivon_egl_fail (EGL_BAD_ATTRIBUTE);
  }
  return EGL_TRUE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglSurfaceAttrib (EGLDisplay dpy, EGLSurface surf, EGLint name, EGLint value) {
  if (!orivon_egl_check (dpy) || !orivon_egl_surface (surf)) return EGL_FALSE;
  switch (name) {
    case EGL_MIPMAP_LEVEL: return EGL_TRUE;
    case EGL_MULTISAMPLE_RESOLVE: return value == EGL_MULTISAMPLE_RESOLVE_DEFAULT ? EGL_TRUE : orivon_egl_fail (EGL_BAD_MATCH);
    case EGL_SWAP_BEHAVIOR: return value == EGL_BUFFER_DESTROYED ? EGL_TRUE : orivon_egl_fail (EGL_BAD_MATCH);
    default: return orivon_egl_fail (EGL_BAD_ATTRIBUTE);
  }
}
EGLAPI EGLBoolean EGLAPIENTRY eglSwapInterval (EGLDisplay dpy, EGLint interval) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  if (!orivon_gl_ctx) return orivon_egl_fail (EGL_BAD_CONTEXT);
  if (!orivon_egl_draw) return orivon_egl_fail (EGL_BAD_SURFACE);
  orivon_egl_draw->interval = interval <= 0 ? 0 : 1;
  return EGL_TRUE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglBindTexImage (EGLDisplay dpy, EGLSurface s, EGLint b) {
  (void) b;
  if (orivon_egl_check (dpy) && orivon_egl_surface (s)) orivon_egl_fail (EGL_BAD_MATCH);
  return EGL_FALSE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglReleaseTexImage (EGLDisplay dpy, EGLSurface s, EGLint b) { return eglBindTexImage (dpy, s, b); }
EGLAPI EGLBoolean EGLAPIENTRY eglCopyBuffers (EGLDisplay dpy, EGLSurface s, EGLNativePixmapType target) {
  (void) target;
  if (orivon_egl_check (dpy) && orivon_egl_surface (s)) orivon_egl_fail (EGL_BAD_NATIVE_PIXMAP);
  return EGL_FALSE;
}

int orivon_egl_hand_over (struct orivon_surface *s, uint32_t frame) {
  uint32_t *w = orivon_gl_record_sync (OP_Swap, 8);
  if (!w) return -1;
  w[0] = s->id, w[1] = frame;
  int ok = orivon_gl_wait () == 0 && *(const uint32_t *) orivon_gl_reply () == 1;
  orivon_gl_done ();
  if (ok) s->drawn = 0;
  if (ok && orivon_gl_ctx) orivon_gl_ctx->presenting = 1;
  return ok ? 0 : -1;
}

EGLAPI EGLBoolean EGLAPIENTRY eglSwapBuffers (EGLDisplay dpy, EGLSurface surf) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  struct orivon_surface *s = orivon_egl_surface (surf);
  if (!s) return EGL_FALSE;
  if (s != orivon_egl_draw || !orivon_gl_ctx) return orivon_egl_fail (EGL_BAD_SURFACE);
#ifdef ORIVON_DESKTOP_GL
  orivon_libgl_presenting ();
#endif
  if (!s->window) return EGL_TRUE;
  first_draw (); /* a frame with nothing drawn takes a resize asked before it; a drawn one keeps its size until the next */
  return orivon_wayland_swap (s);
}
EGLAPI EGLBoolean EGLAPIENTRY eglSwapBuffersWithDamageKHR (EGLDisplay dpy, EGLSurface s, const EGLint *rects, EGLint n) {
  (void) rects, (void) n;
  return eglSwapBuffers (dpy, s);
}
EGLAPI EGLBoolean EGLAPIENTRY eglSwapBuffersWithDamageEXT (EGLDisplay dpy, EGLSurface s, const EGLint *rects, EGLint n) {
  return eglSwapBuffersWithDamageKHR (dpy, s, rects, n);
}
uint32_t orivon_egl_next_frame (void) { return __atomic_add_fetch (&frames, 1, __ATOMIC_RELAXED); }
