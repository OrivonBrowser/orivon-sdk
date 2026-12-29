/* Contexts and what is current. */
#include <stdlib.h>
#include <string.h>
#include "egl.h"

__thread struct orivon_surface *orivon_egl_draw, *orivon_egl_read;

struct egl_context {
  struct orivon_context gl;
  const struct orivon_config *config;
  int current, destroyed;
};
static uint32_t ids = 1;

static void release (struct egl_context *c) {
  if (c->current || !c->destroyed) return;
  uint32_t *w = orivon_gl_record_plain (OP_DestroyContext, 0, 4);
  if (w) w[0] = c->gl.id, orivon_gl_end ();
  if (--c->gl.share->refs == 0) {
    struct orivon_share *s = c->gl.share;
    for (int i = 0; i < 64; i++) {
      for (struct orivon_buffer *b = s->buffers[i], *next; b; b = next) next = b->next, free (b->shadow), free (b->map), free (b);
      for (struct orivon_location *l = s->locations[i], *next; l; l = next) next = l->next, free (l);
      for (struct orivon_name *n = s->names[i], *next; n; n = next) next = n->next, free (n);
    }
    free (s);
  }
  for (struct orivon_vao *v = c->gl.vaos, *next; v; v = next) next = v->next, free (v);
  free (c->gl.extensions);
  free (c);
}

EGLAPI EGLContext EGLAPIENTRY eglCreateContext (EGLDisplay dpy, EGLConfig config, EGLContext share, const EGLint *attribs) {
  if (!orivon_egl_check (dpy)) return EGL_NO_CONTEXT;
  const struct orivon_config *cfg = config ? config : &orivon_configs[1];
  if (cfg < orivon_configs || cfg >= orivon_configs + ORIVON_CONFIGS) { orivon_egl_fail (EGL_BAD_CONFIG); return EGL_NO_CONTEXT; }
  int version = 1, minor = 0;
  for (const EGLint *a = attribs; a && *a != EGL_NONE; a += 2)
    if (a[0] == EGL_CONTEXT_MAJOR_VERSION) version = a[1];
    else if (a[0] == EGL_CONTEXT_MINOR_VERSION) minor = a[1];
#ifdef ORIVON_DESKTOP_GL
  if (eglQueryAPI () == EGL_OPENGL_API) {
    /* What is carried is OpenGL 2.1: a request for a later or a core context is refused, not half met. */
    int core = 0;
    for (const EGLint *a = attribs; a && *a != EGL_NONE; a += 2)
      if (a[0] == EGL_CONTEXT_OPENGL_PROFILE_MASK && (a[1] & EGL_CONTEXT_OPENGL_CORE_PROFILE_BIT)) core = 1;
    if (version > 2 || core) {
      static int said;
      orivon_gl_say_once (&said, "OpenGL 3 and core profile contexts are not supported: libGL carries OpenGL 2.1");
      orivon_egl_fail (EGL_BAD_MATCH);
      return EGL_NO_CONTEXT;
    }
    version = 3, minor = 0; /* underneath */
  }
#endif
  /* 3.1 and 3.2 are refused, not half met: a program that asks for them writes shaders WebGL has no version for. */
  if (version < 2 || version > 3 || minor > 0) { orivon_egl_fail (EGL_BAD_MATCH); return EGL_NO_CONTEXT; }
  struct egl_context *c = calloc (1, sizeof *c), *other = share;
  if (!c) { orivon_egl_fail (EGL_BAD_ALLOC); return EGL_NO_CONTEXT; }
  c->config = cfg;
  c->gl.id = __atomic_fetch_add (&ids, 1, __ATOMIC_RELAXED);
  c->gl.version = version;
  c->gl.share = other ? other->gl.share : calloc (1, sizeof *c->gl.share);
  if (!c->gl.share) { free (c); orivon_egl_fail (EGL_BAD_ALLOC); return EGL_NO_CONTEXT; }
  c->gl.vao = &c->gl.default_vao;
  for (int i = 0; i < ORIVON_ATTRIBS; i++) c->gl.default_vao.attrib[i].size = 4, c->gl.default_vao.attrib[i].type = GL_FLOAT;
  orivon_gl_kept_start (&c->gl);
  c->gl.unpack.alignment = c->gl.pack.alignment = 4;
  uint32_t *w = orivon_gl_record_plain (OP_CreateContext, ORIVON_RECORD_SYNC, 28);
  int ok = 0;
  if (w) {
    w[0] = c->gl.id, w[1] = other ? other->gl.id : 0, w[2] = (uint32_t) version, w[3] = cfg->alpha > 0;
    w[4] = cfg->depth > 0, w[5] = cfg->stencil > 0, w[6] = (uint32_t) cfg->samples;
    ok = orivon_gl_wait () == 0 && *(const uint32_t *) orivon_gl_reply () == 1;
    orivon_gl_done ();
  }
  if (!ok) {
    if (!other) free (c->gl.share);
    free (c);
    orivon_egl_fail (EGL_BAD_ALLOC);
    return EGL_NO_CONTEXT;
  }
  c->gl.share->refs++;
  return c;
}

EGLAPI EGLBoolean EGLAPIENTRY eglDestroyContext (EGLDisplay dpy, EGLContext context) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  if (!context) return orivon_egl_fail (EGL_BAD_CONTEXT);
  struct egl_context *c = context;
  c->destroyed = 1;
  release (c);
  return EGL_TRUE;
}

static void send_current (struct orivon_context *c) {
  uint32_t *w = orivon_gl_record_plain (OP_MakeCurrent, 0, 12);
  if (w) w[0] = c ? c->id : 0, w[1] = c ? c->draw : 0, w[2] = c ? c->read : 0, orivon_gl_end ();
}

EGLAPI EGLBoolean EGLAPIENTRY eglMakeCurrent (EGLDisplay dpy, EGLSurface draw, EGLSurface read, EGLContext context) {
  struct orivon_display *d = orivon_egl_check (dpy);
  if (!d) return EGL_FALSE;
  struct egl_context *c = context, *old = (struct egl_context *) orivon_gl_ctx;
  struct orivon_surface *to = draw, *from = read;
  if (!c && (to || from)) return orivon_egl_fail (EGL_BAD_MATCH);
  if (c && (to == NULL) != (from == NULL)) return orivon_egl_fail (EGL_BAD_MATCH);
  if (old) old->current = 0, orivon_gl_forget (&old->gl);
  struct orivon_surface *was[2] = { orivon_egl_draw, orivon_egl_read };
  orivon_egl_draw = to, orivon_egl_read = from;
  if (to) to->current++;
  if (from) from->current++;
  for (int i = 0; i < 2; i++)
    if (was[i] && --was[i]->current == 0 && was[i]->destroyed) orivon_wayland_drop (was[i]);
  orivon_gl_ctx = c ? &c->gl : NULL;
  orivon_egl_display = c ? d : NULL;
  if (c) {
    c->current = 1;
    c->gl.draw = to ? to->id : 0, c->gl.read = from ? from->id : 0;
    if (to) {
      if (to->window) orivon_wayland_size (to->window, &to->width, &to->height);
      orivon_egl_size (to);
    }
    if (from && from != to) orivon_egl_size (from);
    send_current (&c->gl);
  } else send_current (NULL);
  if (old && old != c) release (old);
#ifdef ORIVON_DESKTOP_GL
  if (c) orivon_libgl_current ();
#endif
  return EGL_TRUE;
}

EGLAPI EGLContext EGLAPIENTRY eglGetCurrentContext (void) { return orivon_gl_ctx; }
EGLAPI EGLSurface EGLAPIENTRY eglGetCurrentSurface (EGLint which) { return which == EGL_READ ? orivon_egl_read : orivon_egl_draw; }
EGLAPI EGLDisplay EGLAPIENTRY eglGetCurrentDisplay (void) { return orivon_egl_display ? orivon_egl_display : EGL_NO_DISPLAY; }
EGLAPI EGLBoolean EGLAPIENTRY eglReleaseThread (void) {
  if (orivon_gl_ctx) eglMakeCurrent (orivon_egl_display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
  orivon_egl_error = EGL_SUCCESS;
  return EGL_TRUE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglQueryContext (EGLDisplay dpy, EGLContext context, EGLint name, EGLint *value) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  struct egl_context *c = context;
  if (!c) return orivon_egl_fail (EGL_BAD_CONTEXT);
  switch (name) {
    case EGL_CONFIG_ID: *value = c->config->id; break;
    case EGL_CONTEXT_CLIENT_VERSION: *value = c->gl.version; break;
    case EGL_CONTEXT_CLIENT_TYPE: *value = EGL_OPENGL_ES_API; break;
    case EGL_RENDER_BUFFER: *value = EGL_BACK_BUFFER; break;
    default: return orivon_egl_fail (EGL_BAD_ATTRIBUTE);
  }
  return EGL_TRUE;
}
