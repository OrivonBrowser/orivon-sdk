/* The state that the program's own calls determine, kept so that a question about it does not cross to the display.
 * A call whose effect is not certain forgets the value, and the next question asks. */
#include <stdlib.h>
#include <string.h>
#include "internal.h"

static const GLenum caps[] = {
  GL_BLEND, GL_CULL_FACE, GL_DEPTH_TEST, GL_POLYGON_OFFSET_FILL, GL_SAMPLE_ALPHA_TO_COVERAGE, GL_SAMPLE_COVERAGE, GL_SCISSOR_TEST,
  GL_STENCIL_TEST, GL_RASTERIZER_DISCARD, GL_PRIMITIVE_RESTART_FIXED_INDEX, GL_DITHER,
};

static int find (const struct orivon_kept *k, GLenum pname) {
  for (int i = 0; i < k->count; i++)
    if (k->at[i].pname == pname) return i;
  return -1;
}
static void put (struct orivon_context *c, GLenum pname, int n, const double *v) {
  struct orivon_kept *k = &c->kept;
  int i = find (k, pname);
  if (i < 0) {
    if (k->count == ORIVON_KEPT) return;
    i = k->count++, k->at[i].pname = pname;
  }
  k->at[i].n = n;
  memcpy (k->at[i].v, v, (size_t) n * sizeof *v);
}
static void forget (struct orivon_context *c, GLenum pname) {
  int i = find (&c->kept, pname);
  if (i >= 0) c->kept.at[i] = c->kept.at[--c->kept.count];
}
static void one (GLenum pname, double v) {
  if (orivon_gl_ctx) put (orivon_gl_ctx, pname, 1, &v);
}
static void four (GLenum pname, double a, double b, double c, double d) {
  double v[4] = { a, b, c, d };
  if (orivon_gl_ctx) put (orivon_gl_ctx, pname, 4, v);
}
/* A call that may not have taken what it was given: glGetError is to ask. */
static void doubt (void) {
  if (orivon_gl_ctx) orivon_gl_ctx->doubt = 1;
}
static void drop (GLenum pname) {
  if (orivon_gl_ctx) forget (orivon_gl_ctx, pname), doubt ();
}
/* One value, kept where the call is sure to have taken it. */
static void set (GLenum pname, double v, int sure) {
  if (sure) one (pname, v);
  else drop (pname);
}

void orivon_gl_kept_start (struct orivon_context *c) {
  static const struct { GLenum pname; double v; } start[] = {
    { GL_ACTIVE_TEXTURE, GL_TEXTURE0 }, { GL_CURRENT_PROGRAM, 0 }, { GL_FRAMEBUFFER_BINDING, 0 }, { GL_READ_FRAMEBUFFER_BINDING, 0 },
    { GL_RENDERBUFFER_BINDING, 0 }, { GL_CULL_FACE_MODE, GL_BACK }, { GL_FRONT_FACE, GL_CCW }, { GL_DEPTH_FUNC, GL_LESS },
    { GL_DEPTH_WRITEMASK, 1 }, { GL_DEPTH_CLEAR_VALUE, 1 }, { GL_STENCIL_CLEAR_VALUE, 0 }, { GL_LINE_WIDTH, 1 },
    { GL_POLYGON_OFFSET_FACTOR, 0 }, { GL_POLYGON_OFFSET_UNITS, 0 }, { GL_BLEND_SRC_RGB, GL_ONE }, { GL_BLEND_SRC_ALPHA, GL_ONE },
    { GL_BLEND_DST_RGB, GL_ZERO }, { GL_BLEND_DST_ALPHA, GL_ZERO }, { GL_BLEND_EQUATION_RGB, GL_FUNC_ADD },
    { GL_BLEND_EQUATION_ALPHA, GL_FUNC_ADD },
  };
  for (size_t i = 0; i < sizeof start / sizeof *start; i++) put (c, start[i].pname, 1, &start[i].v);
  for (size_t i = 0; i < sizeof caps / sizeof *caps; i++) {
    double v = caps[i] == GL_DITHER;
    put (c, caps[i], 1, &v);
  }
  double zero[4] = { 0, 0, 0, 0 }, ones[4] = { 1, 1, 1, 1 }, range[2] = { 0, 1 };
  put (c, GL_COLOR_CLEAR_VALUE, 4, zero), put (c, GL_BLEND_COLOR, 4, zero);
  put (c, GL_COLOR_WRITEMASK, 4, ones), put (c, GL_DEPTH_RANGE, 2, range);
}

static const GLenum unit_pnames[4] = { GL_TEXTURE_BINDING_2D, GL_TEXTURE_BINDING_CUBE_MAP, GL_TEXTURE_BINDING_3D, GL_TEXTURE_BINDING_2D_ARRAY };
static int unit (struct orivon_context *c) {
  int i = find (&c->kept, GL_ACTIVE_TEXTURE);
  return i < 0 ? -1 : (int) c->kept.at[i].v[0] - GL_TEXTURE0;
}

int orivon_gl_kept_get (GLenum pname, double *v) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c) return -1;
  int u = unit (c);
  for (int t = 0; u >= 0 && t < 4; t++)
    if (pname == unit_pnames[t]) { v[0] = c->kept.texture[u][t]; return 1; }
  if (u >= 0 && pname == GL_SAMPLER_BINDING) { v[0] = c->kept.sampler[u]; return 1; }
  int i = find (&c->kept, pname);
  if (i < 0) return -1;
  memcpy (v, c->kept.at[i].v, (size_t) c->kept.at[i].n * sizeof *v);
  return c->kept.at[i].n;
}
/* The viewport and the scissor box start as the surface's size, which the display knows. */
void orivon_gl_kept_learn (GLenum pname, const double *v, int n) {
  if (orivon_gl_ctx && n == 4 && (pname == GL_VIEWPORT || pname == GL_SCISSOR_BOX)) put (orivon_gl_ctx, pname, 4, v);
}

pthread_mutex_t orivon_gl_names = PTHREAD_MUTEX_INITIALIZER;
static struct orivon_name **place (struct orivon_context *c, uint32_t kind, GLuint id) {
  struct orivon_name **at = &c->share->names[id % 64];
  while (*at && !((*at)->id == id && (*at)->kind == kind)) at = &(*at)->next;
  return at;
}
GLenum orivon_gl_known (uint32_t kind, GLuint id) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c || !id) return 0;
  orivon_gl_shared_lock ();
  struct orivon_name *n = *place (c, kind, id);
  GLenum known = n ? n->known : 0;
  orivon_gl_shared_unlock ();
  return known;
}
void orivon_gl_know (uint32_t kind, GLuint id, GLenum known) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c || !id) return;
  orivon_gl_shared_lock ();
  struct orivon_name **at = place (c, kind, id), *n = *at;
  if (n && !known) *at = n->next, free (n);
  else if (n) n->known = known;
  else if (known && (n = malloc (sizeof *n))) *n = (struct orivon_name) { kind, id, known, NULL }, *at = n;
  orivon_gl_shared_unlock ();
}
/* Deleting unbinds from the current context. */
void orivon_gl_kept_deleted (uint32_t kind, GLuint name) {
  struct orivon_context *c = orivon_gl_ctx;
  if (!c || !name) return;
  if (kind == IS_TEXTURE || kind == IS_RENDERBUFFER || kind == IS_FRAMEBUFFER) __atomic_add_fetch (&c->share->fb_generation, 1, __ATOMIC_RELAXED);
  struct orivon_kept *k = &c->kept;
  for (int u = 0; u < ORIVON_UNITS; u++) {
    for (int t = 0; kind == IS_TEXTURE && t < 4; t++)
      if (k->texture[u][t] == name) k->texture[u][t] = 0;
    if (kind == IS_SAMPLER && k->sampler[u] == name) k->sampler[u] = 0;
  }
  double v;
  if (kind == IS_RENDERBUFFER && orivon_gl_kept_get (GL_RENDERBUFFER_BINDING, &v) == 1 && v == name) one (GL_RENDERBUFFER_BINDING, 0);
  if (kind == IS_FRAMEBUFFER && orivon_gl_kept_get (GL_FRAMEBUFFER_BINDING, &v) == 1 && v == name) one (GL_FRAMEBUFFER_BINDING, 0);
  if (kind == IS_FRAMEBUFFER && orivon_gl_kept_get (GL_READ_FRAMEBUFFER_BINDING, &v) == 1 && v == name) one (GL_READ_FRAMEBUFFER_BINDING, 0);
  if (kind == IS_TEXTURE || kind == IS_SYNC) orivon_gl_know (kind, name, 0);
}

int orivon_gl_kept_is_cap (GLenum pname) {
  for (size_t i = 0; i < sizeof caps / sizeof *caps; i++)
    if (caps[i] == pname) return 1;
  return 0;
}
static void capability (GLenum cap, int on) {
  if (orivon_gl_kept_is_cap (cap)) one (cap, on);
  else doubt ();
}
void orivon_gl_track_Enable (GLenum cap) { capability (cap, 1); }
void orivon_gl_track_Disable (GLenum cap) { capability (cap, 0); }

/* A size WebGL may clamp is asked. */
void orivon_gl_track_Viewport (GLint x, GLint y, GLsizei width, GLsizei height) {
  if (width < 0 || height < 0) { doubt (); return; }
  if (width > 4096 || height > 4096 || x < -4096 || x > 4096 || y < -4096 || y > 4096) drop (GL_VIEWPORT);
  else four (GL_VIEWPORT, x, y, width, height);
}
void orivon_gl_track_Scissor (GLint x, GLint y, GLsizei width, GLsizei height) {
  if (width >= 0 && height >= 0) four (GL_SCISSOR_BOX, x, y, width, height);
  else doubt ();
}
void orivon_gl_track_ColorMask (GLboolean r, GLboolean g, GLboolean b, GLboolean a) { four (GL_COLOR_WRITEMASK, r != 0, g != 0, b != 0, a != 0); }
void orivon_gl_track_ClearColor (GLfloat r, GLfloat g, GLfloat b, GLfloat a) { four (GL_COLOR_CLEAR_VALUE, r, g, b, a); }
static double unit_range (GLfloat f) { return f > 0 ? f < 1 ? f : 1 : 0; }
void orivon_gl_track_BlendColor (GLfloat r, GLfloat g, GLfloat b, GLfloat a) {
  if (r == unit_range (r) && g == unit_range (g) && b == unit_range (b) && a == unit_range (a)) four (GL_BLEND_COLOR, r, g, b, a);
  else drop (GL_BLEND_COLOR);
}
void orivon_gl_track_ClearDepthf (GLfloat d) { one (GL_DEPTH_CLEAR_VALUE, unit_range (d)); }
void orivon_gl_track_ClearStencil (GLint s) { one (GL_STENCIL_CLEAR_VALUE, s); }

static int factor (GLenum f) { return f <= GL_ONE || (f >= GL_SRC_COLOR && f <= GL_SRC_ALPHA_SATURATE) || (f >= GL_CONSTANT_COLOR && f <= GL_ONE_MINUS_CONSTANT_ALPHA); }
/* WebGL refuses a constant colour beside a constant alpha. */
static int constant (GLenum f) { return f == GL_CONSTANT_COLOR || f == GL_ONE_MINUS_CONSTANT_COLOR ? 1 : f == GL_CONSTANT_ALPHA || f == GL_ONE_MINUS_CONSTANT_ALPHA ? 2 : 0; }
void orivon_gl_track_BlendFuncSeparate (GLenum srgb, GLenum drgb, GLenum salpha, GLenum dalpha) {
  int sure = factor (srgb) && factor (drgb) && factor (salpha) && factor (dalpha) && (constant (srgb) | constant (drgb)) != 3;
  set (GL_BLEND_SRC_RGB, srgb, sure), set (GL_BLEND_DST_RGB, drgb, sure);
  set (GL_BLEND_SRC_ALPHA, salpha, sure), set (GL_BLEND_DST_ALPHA, dalpha, sure);
}
void orivon_gl_track_BlendFunc (GLenum src, GLenum dst) { orivon_gl_track_BlendFuncSeparate (src, dst, src, dst); }
static int equation (GLenum e) { return e == GL_FUNC_ADD || e == GL_FUNC_SUBTRACT || e == GL_FUNC_REVERSE_SUBTRACT || e == GL_MIN || e == GL_MAX; }
void orivon_gl_track_BlendEquationSeparate (GLenum rgb, GLenum alpha) {
  set (GL_BLEND_EQUATION_RGB, rgb, equation (rgb) && equation (alpha));
  set (GL_BLEND_EQUATION_ALPHA, alpha, equation (rgb) && equation (alpha));
}
void orivon_gl_track_BlendEquation (GLenum mode) { orivon_gl_track_BlendEquationSeparate (mode, mode); }

static int face (GLenum f) { return f == GL_FRONT || f == GL_BACK || f == GL_FRONT_AND_BACK; }
static int compare (GLenum f) { return f >= GL_NEVER && f <= GL_ALWAYS; }
void orivon_gl_track_CullFace (GLenum mode) { set (GL_CULL_FACE_MODE, mode, face (mode)); }
void orivon_gl_track_FrontFace (GLenum mode) { set (GL_FRONT_FACE, mode, mode == GL_CW || mode == GL_CCW); }
void orivon_gl_track_DepthFunc (GLenum func) { set (GL_DEPTH_FUNC, func, compare (func)); }
void orivon_gl_track_DepthMask (GLboolean flag) { one (GL_DEPTH_WRITEMASK, flag != 0); }
void orivon_gl_track_DepthRangef (GLfloat n, GLfloat f) {
  double v[2] = { unit_range (n), unit_range (f) };
  if (n <= f && orivon_gl_ctx) put (orivon_gl_ctx, GL_DEPTH_RANGE, 2, v);
  else drop (GL_DEPTH_RANGE);
}
void orivon_gl_track_LineWidth (GLfloat width) { set (GL_LINE_WIDTH, width, width > 0); }
void orivon_gl_track_PolygonOffset (GLfloat f, GLfloat units) { one (GL_POLYGON_OFFSET_FACTOR, f), one (GL_POLYGON_OFFSET_UNITS, units); }

void orivon_gl_track_StencilFuncSeparate (GLenum on, GLenum func, GLint ref, GLuint mask) {
  /* The reference value is read clamped to the bits of the framebuffer's stencil, so it is asked. */
  int sure = face (on) && compare (func);
  (void) ref;
  if (on != GL_BACK) set (GL_STENCIL_FUNC, func, sure), set (GL_STENCIL_VALUE_MASK, mask, sure);
  if (on != GL_FRONT) set (GL_STENCIL_BACK_FUNC, func, sure), set (GL_STENCIL_BACK_VALUE_MASK, mask, sure);
}
void orivon_gl_track_StencilFunc (GLenum func, GLint ref, GLuint mask) { orivon_gl_track_StencilFuncSeparate (GL_FRONT_AND_BACK, func, ref, mask); }
void orivon_gl_track_StencilMaskSeparate (GLenum on, GLuint mask) {
  if (on != GL_BACK) set (GL_STENCIL_WRITEMASK, mask, face (on));
  if (on != GL_FRONT) set (GL_STENCIL_BACK_WRITEMASK, mask, face (on));
}
void orivon_gl_track_StencilMask (GLuint mask) { orivon_gl_track_StencilMaskSeparate (GL_FRONT_AND_BACK, mask); }
static int operation (GLenum o) { return o == GL_KEEP || o == GL_ZERO || o == GL_REPLACE || o == GL_INCR || o == GL_DECR || o == GL_INVERT || o == GL_INCR_WRAP || o == GL_DECR_WRAP; }
void orivon_gl_track_StencilOpSeparate (GLenum on, GLenum fail, GLenum zfail, GLenum zpass) {
  int sure = face (on) && operation (fail) && operation (zfail) && operation (zpass);
  if (on != GL_BACK) set (GL_STENCIL_FAIL, fail, sure), set (GL_STENCIL_PASS_DEPTH_FAIL, zfail, sure), set (GL_STENCIL_PASS_DEPTH_PASS, zpass, sure);
  if (on != GL_FRONT) set (GL_STENCIL_BACK_FAIL, fail, sure), set (GL_STENCIL_BACK_PASS_DEPTH_FAIL, zfail, sure), set (GL_STENCIL_BACK_PASS_DEPTH_PASS, zpass, sure);
}
void orivon_gl_track_StencilOp (GLenum fail, GLenum zfail, GLenum zpass) { orivon_gl_track_StencilOpSeparate (GL_FRONT_AND_BACK, fail, zfail, zpass); }

void orivon_gl_track_ActiveTexture (GLenum texture) { set (GL_ACTIVE_TEXTURE, texture, texture >= GL_TEXTURE0 && texture < GL_TEXTURE0 + ORIVON_UNITS); }
void orivon_gl_track_BindSampler (GLuint at, GLuint sampler) {
  if (orivon_gl_ctx && at < ORIVON_UNITS) orivon_gl_ctx->kept.sampler[at] = sampler;
}
/* A texture keeps the target it was first bound to: binding it to another is an error, which changes nothing. */
void orivon_gl_track_BindTexture (GLenum target, GLuint texture) {
  struct orivon_context *c = orivon_gl_ctx;
  orivon_gl_name_used (IS_TEXTURE, texture);
  int t = target == GL_TEXTURE_2D ? 0 : target == GL_TEXTURE_CUBE_MAP ? 1 : target == GL_TEXTURE_3D ? 2 : target == GL_TEXTURE_2D_ARRAY ? 3 : -1;
  if (t < 0) doubt ();
  if (!c || t < 0) return;
  GLenum first = orivon_gl_known (IS_TEXTURE, texture);
  if (first && first != target) { doubt (); return; }
  if (!first) orivon_gl_know (IS_TEXTURE, texture, target);
  int u = unit (c);
  if (u >= 0) c->kept.texture[u][t] = texture;
}
/* A program that did not link cannot be used: which is current is known only of one seen to be linked. */
void orivon_gl_track_UseProgram (GLuint program) {
  set (GL_CURRENT_PROGRAM, program, !program || orivon_gl_known (IS_PROGRAM, program));
}
void orivon_gl_track_BindFramebuffer (GLenum target, GLuint framebuffer) {
  orivon_gl_name_used (IS_FRAMEBUFFER, framebuffer);
  if (target == GL_FRAMEBUFFER || target == GL_DRAW_FRAMEBUFFER) one (GL_FRAMEBUFFER_BINDING, framebuffer);
  if (target == GL_FRAMEBUFFER || target == GL_READ_FRAMEBUFFER) one (GL_READ_FRAMEBUFFER_BINDING, framebuffer);
  else if (target != GL_DRAW_FRAMEBUFFER) doubt ();
}
void orivon_gl_track_BindRenderbuffer (GLenum target, GLuint renderbuffer) {
  orivon_gl_name_used (IS_RENDERBUFFER, renderbuffer);
  if (target == GL_RENDERBUFFER) one (GL_RENDERBUFFER_BINDING, renderbuffer);
  else doubt ();
}
