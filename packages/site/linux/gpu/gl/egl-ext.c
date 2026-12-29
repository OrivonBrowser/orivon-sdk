/* EGL images, fences, and the addresses of functions. */
#include <stdlib.h>
#include <string.h>
#define GL_GLEXT_PROTOTYPES
#include "egl.h"
#include <GLES2/gl2ext.h>

static uint32_t images = 1;

static EGLImage image (EGLDisplay dpy, EGLContext context, EGLenum target, EGLClientBuffer buffer) {
  if (!orivon_egl_check (dpy)) return EGL_NO_IMAGE;
  struct orivon_context *c = context;
  if (target != EGL_GL_TEXTURE_2D || !c) { orivon_egl_fail (EGL_BAD_PARAMETER); return EGL_NO_IMAGE; }
  uint32_t id = __atomic_fetch_add (&images, 1, __ATOMIC_RELAXED);
  uint32_t *w = orivon_gl_record_plain (OP_ImageCreate, 0, 12);
  if (!w) return EGL_NO_IMAGE;
  w[0] = id, w[1] = c->id, w[2] = (uint32_t) (uintptr_t) buffer;
  orivon_gl_end ();
  return (EGLImage) (uintptr_t) id;
}
EGLAPI EGLImage EGLAPIENTRY eglCreateImage (EGLDisplay dpy, EGLContext c, EGLenum target, EGLClientBuffer b, const EGLAttrib *a) { (void) a; return image (dpy, c, target, b); }
EGLAPI EGLImageKHR EGLAPIENTRY eglCreateImageKHR (EGLDisplay dpy, EGLContext c, EGLenum target, EGLClientBuffer b, const EGLint *a) { (void) a; return image (dpy, c, target, b); }
EGLAPI EGLBoolean EGLAPIENTRY eglDestroyImage (EGLDisplay dpy, EGLImage img) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  uint32_t *w = orivon_gl_record_plain (OP_ImageDestroy, 0, 4);
  if (w) w[0] = (uint32_t) (uintptr_t) img, orivon_gl_end ();
  return EGL_TRUE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglDestroyImageKHR (EGLDisplay dpy, EGLImageKHR img) { return eglDestroyImage (dpy, img); }
GL_APICALL void GL_APIENTRY glEGLImageTargetTexture2DOES (GLenum target, GLeglImageOES img) {
  uint32_t *w = orivon_gl_record (OP_ImageTarget, 8);
  if (w) w[0] = target, w[1] = (uint32_t) (uintptr_t) img, orivon_gl_end ();
}

/* Fences are OpenGL's own. */
EGLAPI EGLSync EGLAPIENTRY eglCreateSync (EGLDisplay dpy, EGLenum type, const EGLAttrib *a) {
  (void) a;
  if (!orivon_egl_check (dpy)) return EGL_NO_SYNC;
  if (type != EGL_SYNC_FENCE) { orivon_egl_fail (EGL_BAD_ATTRIBUTE); return EGL_NO_SYNC; }
  GLsync s = glFenceSync (GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!s) { orivon_egl_fail (EGL_BAD_MATCH); return EGL_NO_SYNC; }
  glFlush ();
  return (EGLSync) s;
}
EGLAPI EGLSyncKHR EGLAPIENTRY eglCreateSyncKHR (EGLDisplay dpy, EGLenum type, const EGLint *a) { (void) a; return eglCreateSync (dpy, type, NULL); }
EGLAPI EGLBoolean EGLAPIENTRY eglDestroySync (EGLDisplay dpy, EGLSync s) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  glDeleteSync ((GLsync) s);
  return EGL_TRUE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglDestroySyncKHR (EGLDisplay dpy, EGLSyncKHR s) { return eglDestroySync (dpy, s); }
EGLAPI EGLint EGLAPIENTRY eglClientWaitSync (EGLDisplay dpy, EGLSync s, EGLint flags, EGLTime timeout) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  GLenum r = glClientWaitSync ((GLsync) s, (GLbitfield) flags, timeout);
  return r == GL_TIMEOUT_EXPIRED ? EGL_TIMEOUT_EXPIRED : r == GL_WAIT_FAILED ? EGL_FALSE : EGL_CONDITION_SATISFIED;
}
EGLAPI EGLint EGLAPIENTRY eglClientWaitSyncKHR (EGLDisplay dpy, EGLSyncKHR s, EGLint flags, EGLTimeKHR t) { return eglClientWaitSync (dpy, s, flags, t); }
EGLAPI EGLBoolean EGLAPIENTRY eglWaitSync (EGLDisplay dpy, EGLSync s, EGLint flags) { (void) s, (void) flags; return orivon_egl_check (dpy) != NULL; }
EGLAPI EGLint EGLAPIENTRY eglWaitSyncKHR (EGLDisplay dpy, EGLSyncKHR s, EGLint flags) { return (EGLint) eglWaitSync (dpy, s, flags); }
static int sync_attrib (EGLDisplay dpy, EGLSync s, EGLint name, EGLint *v) {
  if (!orivon_egl_check (dpy)) return 0;
  GLint status = 0;
  switch (name) {
    case EGL_SYNC_TYPE: *v = EGL_SYNC_FENCE; return 1;
    case EGL_SYNC_CONDITION: *v = EGL_SYNC_PRIOR_COMMANDS_COMPLETE; return 1;
    case EGL_SYNC_STATUS:
      glGetSynciv ((GLsync) s, GL_SYNC_STATUS, 1, NULL, &status);
      *v = status == GL_SIGNALED ? EGL_SIGNALED : EGL_UNSIGNALED;
      return 1;
    default: orivon_egl_fail (EGL_BAD_ATTRIBUTE); return 0;
  }
}
EGLAPI EGLBoolean EGLAPIENTRY eglGetSyncAttrib (EGLDisplay dpy, EGLSync s, EGLint name, EGLAttrib *value) {
  EGLint v;
  if (!sync_attrib (dpy, s, name, &v)) return EGL_FALSE;
  *value = v;
  return EGL_TRUE;
}
EGLAPI EGLBoolean EGLAPIENTRY eglGetSyncAttribKHR (EGLDisplay dpy, EGLSyncKHR s, EGLint name, EGLint *value) { return sync_attrib (dpy, s, name, value) ? EGL_TRUE : EGL_FALSE; }

struct proc { const char *name; void (*address) (void); };
#define PROC(n) { #n, (void (*) (void)) n },
#define EXT(n, f) { n, (void (*) (void)) f },
static const struct proc procs[] = {
#include "gen/procs.h"
  PROC (glEGLImageTargetTexture2DOES)
  EXT ("glGenVertexArraysOES", glGenVertexArrays) EXT ("glBindVertexArrayOES", glBindVertexArray)
  EXT ("glDeleteVertexArraysOES", glDeleteVertexArrays) EXT ("glIsVertexArrayOES", glIsVertexArray)
  EXT ("glDrawBuffersEXT", glDrawBuffers) EXT ("glDrawArraysInstancedEXT", glDrawArraysInstanced) EXT ("glDrawElementsInstancedEXT", glDrawElementsInstanced)
  EXT ("glVertexAttribDivisorEXT", glVertexAttribDivisor) EXT ("glDrawArraysInstancedANGLE", glDrawArraysInstanced)
  EXT ("glDrawElementsInstancedANGLE", glDrawElementsInstanced) EXT ("glVertexAttribDivisorANGLE", glVertexAttribDivisor)
  EXT ("glMapBufferRangeEXT", glMapBufferRange) EXT ("glUnmapBufferOES", glUnmapBuffer) EXT ("glFlushMappedBufferRangeEXT", glFlushMappedBufferRange)
  EXT ("glBlitFramebufferANGLE", glBlitFramebuffer) EXT ("glRenderbufferStorageMultisampleEXT", glRenderbufferStorageMultisample)
  EXT ("glDiscardFramebufferEXT", glInvalidateFramebuffer)
  PROC (eglBindAPI) PROC (eglBindTexImage) PROC (eglChooseConfig) PROC (eglClientWaitSync) PROC (eglClientWaitSyncKHR) PROC (eglCopyBuffers)
  PROC (eglCreateContext) PROC (eglCreateImage) PROC (eglCreateImageKHR) PROC (eglCreatePbufferFromClientBuffer) PROC (eglCreatePbufferSurface)
  PROC (eglCreatePixmapSurface) PROC (eglCreatePlatformPixmapSurface) PROC (eglCreatePlatformWindowSurface) PROC (eglCreatePlatformWindowSurfaceEXT)
  PROC (eglCreateSync) PROC (eglCreateSyncKHR) PROC (eglCreateWindowSurface) PROC (eglDestroyContext) PROC (eglDestroyImage) PROC (eglDestroyImageKHR)
  PROC (eglDestroySurface) PROC (eglDestroySync) PROC (eglDestroySyncKHR) PROC (eglGetConfigAttrib) PROC (eglGetConfigs) PROC (eglGetCurrentContext)
  PROC (eglGetCurrentDisplay) PROC (eglGetCurrentSurface) PROC (eglGetDisplay) PROC (eglGetError) PROC (eglGetPlatformDisplay)
  PROC (eglGetPlatformDisplayEXT) PROC (eglGetProcAddress) PROC (eglGetSyncAttrib) PROC (eglGetSyncAttribKHR) PROC (eglInitialize)
  PROC (eglMakeCurrent) PROC (eglQueryAPI) PROC (eglQueryContext) PROC (eglQueryString) PROC (eglQuerySurface) PROC (eglReleaseTexImage)
  PROC (eglReleaseThread) PROC (eglSurfaceAttrib) PROC (eglSwapBuffers) PROC (eglSwapBuffersWithDamageEXT) PROC (eglSwapBuffersWithDamageKHR)
  PROC (eglSwapInterval) PROC (eglTerminate) PROC (eglWaitClient) PROC (eglWaitGL) PROC (eglWaitNative) PROC (eglWaitSync) PROC (eglWaitSyncKHR)
};

static void (*lookup (const char *name)) (void) {
  for (size_t i = 0; i < sizeof procs / sizeof *procs; i++)
    if (!strcmp (procs[i].name, name)) return procs[i].address;
  return NULL;
}
#ifdef ORIVON_DESKTOP_GL
/* What libgl.c gives gl4es: the OpenGL ES calls underneath. */
void (*orivon_es_proc (const char *name)) (void) { return lookup (name); }
#endif

EGLAPI __eglMustCastToProperFunctionPointerType EGLAPIENTRY eglGetProcAddress (const char *name) {
#ifdef ORIVON_DESKTOP_GL
  if (strncmp (name, "egl", 3) && eglQueryAPI () == EGL_OPENGL_API) return (__eglMustCastToProperFunctionPointerType) orivon_libgl_proc (name);
#endif
  return (__eglMustCastToProperFunctionPointerType) lookup (name);
}
