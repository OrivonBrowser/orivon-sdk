#include "probe.h"
#include "reset.h"

static void layers (void) {
  glColor4f (1, 0, 0, 0.25f), quad (-1, -1, 0.5f, 0.5f);
  glColor4f (0, 1, 0, 0.75f), quad (-0.5f, -0.5f, 1, 1);
}

static void blend (void) {
  static const GLenum f[] = { GL_ZERO, GL_ONE, GL_SRC_COLOR, GL_ONE_MINUS_SRC_COLOR, GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA, GL_DST_ALPHA, GL_ONE_MINUS_DST_ALPHA, GL_DST_COLOR, GL_ONE_MINUS_DST_COLOR, GL_SRC_ALPHA_SATURATE, GL_CONSTANT_COLOR, GL_ONE_MINUS_CONSTANT_COLOR, GL_CONSTANT_ALPHA, GL_ONE_MINUS_CONSTANT_ALPHA };
  char tag[16];
  glEnable (GL_BLEND), glBlendColor (0.3f, 0.6f, 0.9f, 0.5f);
  for (int i = 0; i < 15; i++) {
    begin_frame (), glClearColor (0.2f, 0.3f, 0.4f, 0.6f), glClear (GL_COLOR_BUFFER_BIT);
    glBlendFunc (f[i], i == 10 ? GL_ONE : GL_ONE_MINUS_SRC_ALPHA), layers ();
    snprintf (tag, sizeof tag, "src%d", i), picture (tag);
  }
  glBlendFunc (GL_ONE, GL_ONE);
  static const GLenum eq[] = { GL_FUNC_ADD, GL_FUNC_SUBTRACT, GL_FUNC_REVERSE_SUBTRACT, GL_MIN, GL_MAX };
  for (int i = 0; i < 5; i++) begin_frame (), glClearColor (0.5f, 0.5f, 0.5f, 1), glClear (GL_COLOR_BUFFER_BIT), glBlendEquation (eq[i]), layers (), snprintf (tag, sizeof tag, "eq%d", i), picture (tag);
  glBlendEquationSeparate (GL_FUNC_SUBTRACT, GL_MAX), glBlendFuncSeparate (GL_ONE, GL_ZERO, GL_ONE, GL_ONE), begin_frame (), layers (), picture ("separate");
  GLint v;
  glGetIntegerv (GL_BLEND_EQUATION_ALPHA, &v), VAL ("eqa %x", v);
  glGetIntegerv (GL_BLEND_SRC_ALPHA, &v), VAL ("srca %x", v);
}

static void logic (void) {
  static const GLenum op[] = { GL_CLEAR, GL_AND, GL_AND_REVERSE, GL_COPY, GL_AND_INVERTED, GL_NOOP, GL_XOR, GL_OR, GL_NOR, GL_EQUIV, GL_INVERT, GL_OR_REVERSE, GL_COPY_INVERTED, GL_OR_INVERTED, GL_NAND, GL_SET };
  char tag[16];
  glEnable (GL_COLOR_LOGIC_OP);
  for (int i = 0; i < 16; i++) {
    begin_frame (), glClearColor (0.6f, 0.2f, 0.8f, 1), glClear (GL_COLOR_BUFFER_BIT), glLogicOp (op[i]), glColor4f (0.8f, 0.6f, 0.2f, 1), quad (-0.5f, -0.5f, 0.5f, 0.5f);
    snprintf (tag, sizeof tag, "op%d", i), picture (tag);
  }
  glLogicOp (GL_COPY);
}

static void alpha (void) {
  static const GLenum fn[] = { GL_NEVER, GL_LESS, GL_EQUAL, GL_LEQUAL, GL_GREATER, GL_NOTEQUAL, GL_GEQUAL, GL_ALWAYS };
  char tag[16];
  glEnable (GL_ALPHA_TEST);
  for (int i = 0; i < 8; i++) {
    begin_frame (), glAlphaFunc (fn[i], 0.5f);
    glColor4f (1, 0, 0, 0.25f), quad (-1, -1, -0.34f, 1), glColor4f (0, 1, 0, 0.5f), quad (-0.34f, -1, 0.34f, 1), glColor4f (0, 0, 1, 0.75f), quad (0.34f, -1, 1, 1);
    snprintf (tag, sizeof tag, "f%d", i), picture (tag);
  }
}

static void depth_stencil (void) {
  static const GLenum fn[] = { GL_NEVER, GL_LESS, GL_EQUAL, GL_LEQUAL, GL_GREATER, GL_NOTEQUAL, GL_GEQUAL, GL_ALWAYS };
  char tag[16];
  glEnable (GL_DEPTH_TEST);
  for (int i = 0; i < 8; i++) {
    begin_frame (), glDepthFunc (GL_ALWAYS), glColor3f (1, 0, 0), quad (-1, -1, 0.3f, 0.3f), glDepthFunc (fn[i]), glColor3f (0, 1, 0), quad (-0.3f, -0.3f, 1, 1);
    snprintf (tag, sizeof tag, "depth%d", i), picture (tag);
  }
  glDisable (GL_DEPTH_TEST), glEnable (GL_STENCIL_TEST);
  static const GLenum op[] = { GL_KEEP, GL_ZERO, GL_REPLACE, GL_INCR, GL_DECR, GL_INVERT, GL_INCR_WRAP, GL_DECR_WRAP };
  for (int i = 0; i < 8; i++) {
    begin_frame (), glClearStencil (1), glClear (GL_STENCIL_BUFFER_BIT);
    glStencilFunc (GL_ALWAYS, 5, ~0u), glStencilOp (GL_KEEP, GL_KEEP, op[i]), glColor3f (0.4f, 0, 0), quad (-1, -1, 0.3f, 0.3f);
    glStencilFunc (GL_EQUAL, 5, ~0u), glStencilOp (GL_KEEP, GL_KEEP, GL_KEEP), glColor3f (0, 1, 0), quad (-1, -1, 1, 1);
    glStencilFunc (GL_EQUAL, i == 1 ? 0 : i == 3 || i == 6 ? 2 : i == 5 ? 254 : 0, ~0u), glColor3f (0, 0, 1), quad (-1, -1, 1, 1);
    snprintf (tag, sizeof tag, "stencil%d", i), picture (tag);
  }
  begin_frame (), glClearStencil (0), glClear (GL_STENCIL_BUFFER_BIT);
  glStencilFuncSeparate (GL_FRONT, GL_ALWAYS, 1, ~0u), glStencilFuncSeparate (GL_BACK, GL_ALWAYS, 1, ~0u);
  glStencilOpSeparate (GL_FRONT, GL_KEEP, GL_KEEP, GL_INCR), glStencilOpSeparate (GL_BACK, GL_KEEP, GL_KEEP, GL_INVERT), glStencilMaskSeparate (GL_BACK, 0x0f);
  glColor3f (0.2f, 0.2f, 0.2f), quad (-1, -1, 0, 0);
  glBegin (GL_TRIANGLES), glVertex2f (0, 0), glVertex2f (0, 1), glVertex2f (1, 0), glEnd ();
  glStencilFunc (GL_EQUAL, 0x0f, ~0u), glStencilOp (GL_KEEP, GL_KEEP, GL_KEEP), glColor3f (1, 1, 0), quad (-1, -1, 1, 1);
  picture ("separate");
  GLint v;
  glGetIntegerv (GL_STENCIL_BACK_PASS_DEPTH_PASS, &v), VAL ("back_pass %x", v);
  glClearStencil (0);
}

static void offset_dither (void) {
  glEnable (GL_DEPTH_TEST);
  glColor3f (1, 0, 0), quad (-0.8f, -0.8f, 0.8f, 0.8f);
  glEnable (GL_POLYGON_OFFSET_FILL), glPolygonOffset (-1, -4), glColor3f (0, 1, 0), quad (-0.5f, -0.5f, 0.5f, 0.5f), picture ("offset");
  glDisable (GL_DITHER), glEnable (GL_DITHER), glHint (GL_PERSPECTIVE_CORRECTION_HINT, GL_NICEST), glHint (GL_FOG_HINT, GL_FASTEST), glSampleCoverage (0.5f, 0);
  glFlush (), glFinish ();
}

static void polygon_modes (void) {
  glPolygonMode (GL_FRONT_AND_BACK, GL_LINE), quad (-0.8f, -0.8f, 0.8f, 0.8f), picture ("fan_lines");
  begin_frame (), glBegin (GL_QUADS), glVertex2f (-0.8f, -0.8f), glVertex2f (0.8f, -0.8f), glVertex2f (0.8f, 0.8f), glVertex2f (-0.8f, 0.8f), glEnd (), picture ("quads_lines");
  begin_frame (), glBegin (GL_POLYGON), glVertex2f (-0.8f, -0.4f), glVertex2f (0, -0.8f), glVertex2f (0.8f, -0.4f), glVertex2f (0.6f, 0.8f), glVertex2f (-0.6f, 0.8f), glEnd (), picture ("polygon_lines");
  begin_frame (), glBegin (GL_TRIANGLE_STRIP), glVertex2f (-0.8f, -0.8f), glVertex2f (0.8f, -0.8f), glVertex2f (-0.8f, 0.8f), glVertex2f (0.8f, 0.8f), glEnd (), picture ("strip_lines");
  begin_frame (), glPolygonMode (GL_FRONT_AND_BACK, GL_POINT), glPointSize (3), quad (-0.8f, -0.8f, 0.8f, 0.8f), picture ("points");
  GLint m[2];
  glGetIntegerv (GL_POLYGON_MODE, m), ints ("mode", m, 2);
}

static void stipple (void) {
  GLubyte pattern[128], back[128];
  for (int i = 0; i < 128; i++) pattern[i] = (i / 16) & 1 ? 0x0f : 0xf0;
  glPolygonStipple (pattern), glEnable (GL_POLYGON_STIPPLE), quad (-1, -1, 1, 1), picture ("polygon");
  glGetPolygonStipple (back), VAL ("back %d", !memcmp (pattern, back, 128));
  glDisable (GL_POLYGON_STIPPLE), begin_frame (), glEnable (GL_LINE_STIPPLE), glLineStipple (2, 0x0f0f);
  glBegin (GL_LINES), glVertex2f (-1, -0.5f), glVertex2f (1, -0.5f), glVertex2f (-1, -1), glVertex2f (1, 1), glEnd (), picture ("line");
}

static void lines_points (void) {
  glLineWidth (5), glBegin (GL_LINES), glVertex2f (-0.8f, -0.5f), glVertex2f (0.8f, 0.5f), glEnd (), picture ("wide_line");
  begin_frame (), glLineWidth (1), glPointSize (7), glBegin (GL_POINTS), glVertex2f (-0.5f, -0.5f), glVertex2f (0.5f, 0.5f), glEnd (), picture ("big_points");
  begin_frame (), glEnable (GL_POINT_SMOOTH), glBegin (GL_POINTS), glVertex2f (0, 0), glEnd (), glDisable (GL_POINT_SMOOTH), picture ("round_points");
  const GLfloat att[] = { 1, 0, 1 };
  GLfloat f[3];
  begin_frame (), glPointSize (16), glPointParameterfv (GL_POINT_DISTANCE_ATTENUATION, att), glPointParameterf (GL_POINT_SIZE_MAX, 12), glPointParameteri (GL_POINT_SIZE_MIN, 2);
  glPointParameteriv (GL_POINT_FADE_THRESHOLD_SIZE, (const GLint[]) { 1 });
  glMatrixMode (GL_PROJECTION), glOrtho (-1, 1, -1, 1, 0, 10), glMatrixMode (GL_MODELVIEW);
  glBegin (GL_POINTS), glVertex3f (-0.4f, 0, -0.5f), glVertex3f (0.4f, 0, -3), glEnd (), picture ("attenuated");
  glGetFloatv (GL_POINT_DISTANCE_ATTENUATION, f), floats ("att", f, 3);
  glGetFloatv (GL_POINT_SIZE_MAX, f), floats ("max", f, 1);
  const GLfloat none[] = { 1, 0, 0 };
  glPointParameterfv (GL_POINT_DISTANCE_ATTENUATION, none), glPointParameterf (GL_POINT_SIZE_MAX, 64), glPointParameterf (GL_POINT_SIZE_MIN, 0);
}

static void sprites (void) {
  checker (), glEnable (GL_TEXTURE_2D), glEnable (GL_POINT_SPRITE), glTexEnvi (GL_POINT_SPRITE, GL_COORD_REPLACE, GL_TRUE), glPointSize (20);
  glBegin (GL_POINTS), glVertex2f (0, 0), glEnd (), picture ("sprite");
  begin_frame (), glPointParameteri (GL_POINT_SPRITE_COORD_ORIGIN, GL_LOWER_LEFT), glBegin (GL_POINTS), glVertex2f (0, 0), glEnd (), picture ("lower_left");
  glPointParameteri (GL_POINT_SPRITE_COORD_ORIGIN, GL_UPPER_LEFT), glTexEnvi (GL_POINT_SPRITE, GL_COORD_REPLACE, GL_FALSE);
}

static void occlusion (void) {
  GLuint q[2], n = 99, avail = 0;
  GLint v;
  glGenQueries (2, q), glEnable (GL_DEPTH_TEST);
  VAL ("is %d", glIsQuery (q[0]));
  glBeginQuery (GL_SAMPLES_PASSED, q[0]), quad (-0.5f, -0.5f, 0.5f, 0.5f), glEndQuery (GL_SAMPLES_PASSED);
  glBeginQuery (GL_SAMPLES_PASSED, q[1]), quad (-0.25f, -0.25f, 0.25f, 0.25f), glEndQuery (GL_SAMPLES_PASSED);
  VAL ("is_after %d", glIsQuery (q[0]));
  glFinish ();
  for (int i = 0; i < 1000 && !avail; i++) glGetQueryObjectuiv (q[0], GL_QUERY_RESULT_AVAILABLE, &avail);
  VAL ("available %d", avail);
  glGetQueryObjectuiv (q[0], GL_QUERY_RESULT, &n), VAL ("all_visible %u", n);
  glGetQueryObjectiv (q[1], GL_QUERY_RESULT, &v), VAL ("all_hidden %d", v);
  glGetQueryiv (GL_SAMPLES_PASSED, GL_QUERY_COUNTER_BITS, &v), VAL ("bits>0 %d", v > 0);
  glGetQueryiv (GL_SAMPLES_PASSED, GL_CURRENT_QUERY, &v), VAL ("current %d", v);
  glDeleteQueries (2, q), VAL ("is_deleted %d", glIsQuery (q[0]));
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "blend", blend }, { "logicop", logic }, { "alpha", alpha }, { "depthstencil", depth_stencil }, { "offset", offset_dither },
    { "polygonmode", polygon_modes }, { "stipple", stipple }, { "linespoints", lines_points }, { "sprites", sprites }, { "occlusion", occlusion } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
