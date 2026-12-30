/* The configurations and what a program may ask of them. */
#include <stdlib.h>
#include "egl.h"

#define C(id, r, g, b, a, d, s, m) { id, r, g, b, a, d, s, m }
#define SET(id, r, g, b, a) C (id, r, g, b, a, 0, 0, 0), C (id + 1, r, g, b, a, 24, 8, 0), C (id + 2, r, g, b, a, 16, 0, 0), \
  C (id + 3, r, g, b, a, 0, 0, 4), C (id + 4, r, g, b, a, 24, 8, 4), C (id + 5, r, g, b, a, 16, 0, 4)
const struct orivon_config orivon_configs[ORIVON_CONFIGS] = { SET (1, 8, 8, 8, 8), SET (7, 8, 8, 8, 0), SET (13, 5, 6, 5, 0) };

static int attribute (const struct orivon_config *c, EGLint name, EGLint *v) {
  int es = EGL_OPENGL_ES2_BIT | EGL_OPENGL_ES3_BIT | ORIVON_DESKTOP_BITS;
  switch (name) {
    case EGL_CONFIG_ID: *v = c->id; break;
    case EGL_RED_SIZE: *v = c->red; break;
    case EGL_GREEN_SIZE: *v = c->green; break;
    case EGL_BLUE_SIZE: *v = c->blue; break;
    case EGL_ALPHA_SIZE: *v = c->alpha; break;
    case EGL_BUFFER_SIZE: *v = c->red + c->green + c->blue + c->alpha; break;
    case EGL_DEPTH_SIZE: *v = c->depth; break;
    case EGL_STENCIL_SIZE: *v = c->stencil; break;
    case EGL_SAMPLES: *v = c->samples; break;
    case EGL_SAMPLE_BUFFERS: *v = c->samples > 0; break;
    case EGL_SURFACE_TYPE: *v = EGL_WINDOW_BIT | EGL_PBUFFER_BIT; break;
    case EGL_RENDERABLE_TYPE: case EGL_CONFORMANT: *v = es; break;
    case EGL_COLOR_BUFFER_TYPE: *v = EGL_RGB_BUFFER; break;
    case EGL_CONFIG_CAVEAT: case EGL_TRANSPARENT_TYPE: *v = EGL_NONE; break;
    case EGL_LUMINANCE_SIZE: case EGL_ALPHA_MASK_SIZE: case EGL_LEVEL: case EGL_NATIVE_RENDERABLE: case EGL_NATIVE_VISUAL_ID:
    case EGL_BIND_TO_TEXTURE_RGB: case EGL_BIND_TO_TEXTURE_RGBA: case EGL_TRANSPARENT_RED_VALUE: case EGL_TRANSPARENT_GREEN_VALUE:
    case EGL_TRANSPARENT_BLUE_VALUE: *v = 0; break;
    case EGL_NATIVE_VISUAL_TYPE: *v = EGL_NONE; break;
    case EGL_MAX_PBUFFER_WIDTH: case EGL_MAX_PBUFFER_HEIGHT: *v = 4096; break;
    case EGL_MAX_PBUFFER_PIXELS: *v = 4096 * 4096; break;
    case EGL_MAX_SWAP_INTERVAL: *v = 1; break;
    case EGL_MIN_SWAP_INTERVAL: *v = 0; break;
    default: return 0;
  }
  return 1;
}

/* The values eglChooseConfig takes for the attributes that are not numbers. */
static int value_of (EGLint name, EGLint want) {
  if (want == EGL_DONT_CARE) return 1;
  switch (name) {
    case EGL_BIND_TO_TEXTURE_RGB: case EGL_BIND_TO_TEXTURE_RGBA: case EGL_NATIVE_RENDERABLE: return want == EGL_FALSE || want == EGL_TRUE;
    case EGL_COLOR_BUFFER_TYPE: return want == EGL_RGB_BUFFER || want == EGL_LUMINANCE_BUFFER;
    case EGL_TRANSPARENT_TYPE: return want == EGL_NONE || want == EGL_TRANSPARENT_RGB;
    default: return 1;
  }
}

static const struct orivon_config *config_of (EGLConfig config) {
  const struct orivon_config *c = config;
  return c >= orivon_configs && c < orivon_configs + ORIVON_CONFIGS ? c : NULL;
}

EGLAPI EGLBoolean EGLAPIENTRY eglGetConfigAttrib (EGLDisplay dpy, EGLConfig config, EGLint name, EGLint *value) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  const struct orivon_config *c = config_of (config);
  if (!c) return orivon_egl_fail (EGL_BAD_CONFIG);
  return attribute (c, name, value) ? EGL_TRUE : orivon_egl_fail (EGL_BAD_ATTRIBUTE);
}

EGLAPI EGLBoolean EGLAPIENTRY eglGetConfigs (EGLDisplay dpy, EGLConfig *configs, EGLint size, EGLint *count) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  if (!count) return orivon_egl_fail (EGL_BAD_PARAMETER);
  if (!configs) { *count = ORIVON_CONFIGS; return EGL_TRUE; }
  int n = size < 0 ? 0 : size < ORIVON_CONFIGS ? size : ORIVON_CONFIGS;
  for (int i = 0; i < n; i++) configs[i] = (EGLConfig) &orivon_configs[i];
  *count = n;
  return EGL_TRUE;
}

/* The order of EGL 1.5, table 3.4: the most bits of the colours asked for first, then the smallest of the rest. */
static __thread int asked[4];
static int order (const void *a, const void *b) {
  const struct orivon_config *x = *(const struct orivon_config *const *) a, *y = *(const struct orivon_config *const *) b;
  int cx = asked[0] * x->red + asked[1] * x->green + asked[2] * x->blue + asked[3] * x->alpha;
  int cy = asked[0] * y->red + asked[1] * y->green + asked[2] * y->blue + asked[3] * y->alpha;
  int sx = x->red + x->green + x->blue + x->alpha, sy = y->red + y->green + y->blue + y->alpha;
  if (cx != cy) return cy - cx;
  if (sx != sy) return sx - sy;
  if (x->samples != y->samples) return x->samples - y->samples;
  if (x->depth != y->depth) return x->depth - y->depth;
  if (x->stencil != y->stencil) return x->stencil - y->stencil;
  return x->id - y->id;
}

EGLAPI EGLBoolean EGLAPIENTRY eglChooseConfig (EGLDisplay dpy, const EGLint *list, EGLConfig *configs, EGLint size, EGLint *count) {
  if (!orivon_egl_check (dpy)) return EGL_FALSE;
  if (!count) return orivon_egl_fail (EGL_BAD_PARAMETER);
  const struct orivon_config *found[ORIVON_CONFIGS];
  int n = 0;
  for (int i = 0; i < 4; i++) asked[i] = 0;
  for (int i = 0; i < ORIVON_CONFIGS; i++) {
    const struct orivon_config *c = &orivon_configs[i];
    int ok = 1;
    for (const EGLint *a = list; a && *a != EGL_NONE; a += 2) {
      EGLint name = a[0], want = a[1], have;
      /* An attribute said twice: the last one counts. */
      const EGLint *later = a + 2;
      while (*later != EGL_NONE && *later != name) later += 2;
      if (*later != EGL_NONE) continue;
      if (name == EGL_MATCH_NATIVE_PIXMAP) continue;
      if (!attribute (c, name, &have) || !value_of (name, want)) return orivon_egl_fail (EGL_BAD_ATTRIBUTE);
      if (want == EGL_DONT_CARE) continue;
      if (name == EGL_RED_SIZE || name == EGL_GREEN_SIZE || name == EGL_BLUE_SIZE || name == EGL_ALPHA_SIZE) {
        asked[name == EGL_RED_SIZE ? 0 : name == EGL_GREEN_SIZE ? 1 : name == EGL_BLUE_SIZE ? 2 : 3] = want > 0;
        ok = ok && have >= want;
      } else if (name == EGL_BUFFER_SIZE || name == EGL_DEPTH_SIZE || name == EGL_STENCIL_SIZE || name == EGL_SAMPLES || name == EGL_SAMPLE_BUFFERS ||
                 name == EGL_LUMINANCE_SIZE || name == EGL_ALPHA_MASK_SIZE)
        ok = ok && have >= want;
      else if (name == EGL_SURFACE_TYPE || name == EGL_RENDERABLE_TYPE || name == EGL_CONFORMANT)
        ok = ok && (have & want) == want;
      else if (name != EGL_MAX_PBUFFER_WIDTH && name != EGL_MAX_PBUFFER_HEIGHT && name != EGL_MAX_PBUFFER_PIXELS && name != EGL_NATIVE_VISUAL_ID)
        ok = ok && have == want;
    }
    if (ok) found[n++] = c;
  }
  qsort (found, (size_t) n, sizeof *found, order);
  if (configs) {
    if (n > size) n = size < 0 ? 0 : size;
    for (int i = 0; i < n; i++) configs[i] = (EGLConfig) found[i];
  }
  *count = n;
  return EGL_TRUE;
}
