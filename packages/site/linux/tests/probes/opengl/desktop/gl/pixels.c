#include "probe.h"
#include "reset.h"

static GLubyte image[8 * 8 * 4];

static void make (void) {
  for (int i = 0; i < 64; i++) image[i * 4] = (GLubyte) (i * 4), image[i * 4 + 1] = (GLubyte) (255 - i * 3), image[i * 4 + 2] = (i / 8 + i) & 1 ? 255 : 0, image[i * 4 + 3] = 255;
}

static void raster (void) {
  GLfloat p[4];
  GLboolean valid;
  make ();
  glRasterPos2f (-0.5f, -0.5f), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("drawpixels");
  glGetFloatv (GL_CURRENT_RASTER_POSITION, p), floats ("pos", p, 2);
  glGetBooleanv (GL_CURRENT_RASTER_POSITION_VALID, &valid), VAL ("valid %d", valid);
  begin_frame (), glRasterPos2i (0, 0), glPixelZoom (2, 2), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("zoom"), glPixelZoom (1, 1);
  begin_frame (), glRasterPos2i (0, 0), glPixelZoom (-1, -1), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("flipzoom"), glPixelZoom (1, 1);
  begin_frame (), glWindowPos2i (4, 6), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("windowpos");
  begin_frame (), glRasterPos2f (0, 0), glDrawPixels (8, 8, GL_RGB, GL_UNSIGNED_BYTE, image), picture ("rgb");
  begin_frame (), glRasterPos2f (0, 0), glDrawPixels (8, 8, GL_LUMINANCE, GL_UNSIGNED_BYTE, image), picture ("luminance");
  begin_frame (), glRasterPos2f (2, 2), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("outside");
}

static void bitmaps (void) {
  static const GLubyte f[] = { 0xff, 0xc0, 0xc0, 0xfc, 0xc0, 0xc0, 0xc0, 0xff };
  glPixelStorei (GL_UNPACK_ALIGNMENT, 1);
  glColor3f (1, 1, 0), glRasterPos2f (-0.5f, 0), glBitmap (8, 8, 0, 0, 10, 0, f), glBitmap (8, 8, 0, 0, 10, 0, f), picture ("advance");
  GLfloat p[4];
  glGetFloatv (GL_CURRENT_RASTER_POSITION, p), floats ("pos", p, 2);
}

static void copy_pixels (void) {
  glColor3f (0, 1, 0), quad (-1, -1, -0.5f, -0.5f);
  glRasterPos2f (0, 0), glCopyPixels (0, 0, 8, 8, GL_COLOR), picture ("copy");
  begin_frame (), quad (-1, -1, -0.5f, -0.5f), glPixelZoom (2, 2), glRasterPos2f (0, 0), glCopyPixels (0, 0, 8, 8, GL_COLOR), picture ("copyzoom");
  glPixelZoom (1, 1);
}

static void transfer (void) {
  make ();
  glPixelTransferf (GL_RED_SCALE, 0.5f), glPixelTransferf (GL_GREEN_BIAS, 0.5f), glPixelTransferi (GL_BLUE_SCALE, 0);
  glRasterPos2f (0, 0), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("scale_bias");
  glPixelTransferf (GL_RED_SCALE, 1), glPixelTransferf (GL_GREEN_BIAS, 0), glPixelTransferi (GL_BLUE_SCALE, 1);
  const GLfloat inverse[] = { 1, 0 };
  glPixelMapfv (GL_PIXEL_MAP_R_TO_R, 2, inverse), glPixelTransferi (GL_MAP_COLOR, 1);
  begin_frame (), glRasterPos2f (0, 0), glDrawPixels (8, 8, GL_RGBA, GL_UNSIGNED_BYTE, image), picture ("map");
  glPixelTransferi (GL_MAP_COLOR, 0);
  GLfloat v; glGetFloatv (GL_RED_SCALE, &v), floats ("redscale", &v, 1);
}

static void read_formats (void) {
  glClearColor (0.2f, 0.4f, 0.6f, 0.8f), glClear (GL_COLOR_BUFFER_BIT);
  GLubyte b[4] = { 0 };
  glReadPixels (1, 1, 1, 1, GL_BGRA, GL_UNSIGNED_BYTE, b), VAL ("bgra %d %d %d %d", b[0], b[1], b[2], b[3]);
  glReadPixels (1, 1, 1, 1, GL_RGB, GL_UNSIGNED_BYTE, b), VAL ("rgb %d %d %d", b[0], b[1], b[2]);
  glReadPixels (1, 1, 1, 1, GL_RED, GL_UNSIGNED_BYTE, b), VAL ("red %d", b[0]);
  glReadPixels (1, 1, 1, 1, GL_ALPHA, GL_UNSIGNED_BYTE, b), VAL ("alpha %d", b[0]);
  glReadPixels (1, 1, 1, 1, GL_LUMINANCE, GL_UNSIGNED_BYTE, b), VAL ("lum %d", b[0]);
  GLfloat f[4] = { 0 };
  glReadPixels (1, 1, 1, 1, GL_RGBA, GL_FLOAT, f), floats ("float", f, 4);
  GLushort s = 0;
  glReadPixels (1, 1, 1, 1, GL_RGB, GL_UNSIGNED_SHORT_5_6_5, &s), VAL ("565 %04x", s);
  glReadBuffer (GL_BACK), glDrawBuffer (GL_BACK), errors ("back");
  glDrawBuffer (GL_NONE), glClearColor (1, 1, 1, 1), glClear (GL_COLOR_BUFFER_BIT), glDrawBuffer (GL_BACK), picture ("drawnone");
}

static void accum (void) {
  glClearAccum (0, 0, 0, 0), glClear (GL_ACCUM_BUFFER_BIT);
  glColor3f (1, 0, 0), quad (-1, -1, 0, 1), glAccum (GL_LOAD, 0.5f);
  begin_frame (), glColor3f (0, 1, 0), quad (0, -1, 1, 1), glAccum (GL_ACCUM, 0.5f);
  glAccum (GL_MULT, 1.5f), glAccum (GL_ADD, 0.1f);
  begin_frame (), glAccum (GL_RETURN, 1), picture ("returned");
}

static void selection (void) {
  GLuint buf[64] = { 0 };
  GLint mode;
  glSelectBuffer (64, buf), glRenderMode (GL_SELECT), glInitNames (), glPushName (0);
  glGetIntegerv (GL_RENDER_MODE, &mode), VAL ("mode %x", mode);
  glMatrixMode (GL_PROJECTION), glOrtho (-0.2, 0.2, -0.2, 0.2, -1, 1), glMatrixMode (GL_MODELVIEW);
  glLoadName (1), quad (-0.1f, -0.1f, 0.1f, 0.1f);
  glLoadName (2), quad (0.5f, 0.5f, 0.8f, 0.8f);
  glLoadName (3), glPushName (4), glBegin (GL_TRIANGLES), glVertex2f (-1, -1), glVertex2f (1, -1), glVertex2f (0, 1), glEnd (), glPopName ();
  GLint hits = glRenderMode (GL_RENDER);
  VAL ("hits %d", hits);
  for (int i = 0, at = 0; i < hits && at < 60; i++) {
    int n = (int) buf[at];
    printf ("VAL hit names %d:", n);
    for (int k = 0; k < n && k < 4; k++) printf (" %u", buf[at + 3 + k]);
    printf ("\n");
    at += 3 + n;
  }
  picture ("nothing_drawn");
  glPopName (); errors ("popname_in_render");
}

static void feedback (void) {
  GLfloat buf[64];
  glFeedbackBuffer (64, GL_3D_COLOR, buf), glRenderMode (GL_FEEDBACK);
  glPassThrough (7), glColor3f (0, 1, 0), glBegin (GL_TRIANGLES), glVertex2f (-0.5f, -0.5f), glVertex2f (0.5f, -0.5f), glVertex2f (0, 0.5f), glEnd ();
  GLint n = glRenderMode (GL_RENDER);
  VAL ("count %d", n);
  if (n > 0) floats ("buffer", buf, n < 24 ? n : 24);
}

static void feedback_kinds (void) {
  static const GLfloat at[] = { -0.5f, -0.5f, 0.5f, -0.5f, 0, 0.5f };
  GLfloat buf[64];
  GLuint l = glGenLists (1);
  glNewList (l, GL_COMPILE), glPassThrough (3), glBegin (GL_LINES), glVertex2f (-0.5f, 0), glVertex2f (2, 0), glEnd (), glEndList ();
  glFeedbackBuffer (64, GL_2D, buf), glRenderMode (GL_FEEDBACK);
  glCallList (l), glBegin (GL_POINTS), glVertex2f (0.25f, 0.25f), glVertex2f (3, 3), glEnd ();
  glVertexPointer (2, GL_FLOAT, 0, at), glEnableClientState (GL_VERTEX_ARRAY), glDrawArrays (GL_TRIANGLES, 0, 3), glDisableClientState (GL_VERTEX_ARRAY);
  GLint n = glRenderMode (GL_RENDER);
  VAL ("count %d", n);
  /* Which of the two line tokens a first segment has, Mesa and the specification tell differently. */
  for (int i = 0; i < n; i++) if (buf[i] == GL_LINE_RESET_TOKEN) buf[i] = GL_LINE_TOKEN;
  if (n > 0) floats ("buffer", buf, n);
  glEnable (GL_CULL_FACE), glCullFace (GL_FRONT);
  glRenderMode (GL_FEEDBACK), quad (-0.5f, -0.5f, 0.5f, 0.5f), VAL ("culled %d", glRenderMode (GL_RENDER));
  glDisable (GL_CULL_FACE), glCullFace (GL_BACK);
  glFeedbackBuffer (3, GL_2D, buf), glRenderMode (GL_FEEDBACK), quad (-1, -1, 1, 1), VAL ("overflow %d", glRenderMode (GL_RENDER));
  picture ("untouched");
}

static void evaluators (void) {
  static const GLfloat curve[4][3] = { { -0.8f, -0.8f, 0 }, { -0.4f, 0.8f, 0 }, { 0.4f, -0.8f, 0 }, { 0.8f, 0.8f, 0 } };
  static const GLfloat patch[2][2][3] = { { { -0.8f, -0.8f, 0 }, { 0.6f, -0.6f, 0 } }, { { -0.6f, 0.6f, 0 }, { 0.8f, 0.8f, 0 } } };
  glMap1f (GL_MAP1_VERTEX_3, 0, 1, 3, 4, &curve[0][0]), glEnable (GL_MAP1_VERTEX_3);
  glBegin (GL_LINE_STRIP); for (int i = 0; i <= 20; i++) glEvalCoord1f (i / 20.0f); glEnd (), picture ("curve");
  begin_frame (), glMapGrid1f (10, 0, 1), glEvalMesh1 (GL_LINE, 0, 10), picture ("mesh1");
  begin_frame (), glPointSize (3), glBegin (GL_POINTS), glEvalPoint1 (0), glEvalPoint1 (5), glEvalPoint1 (10), glEnd (), picture ("point1"), glPointSize (1);
  glDisable (GL_MAP1_VERTEX_3);
  begin_frame (), glMap2f (GL_MAP2_VERTEX_3, 0, 1, 3, 2, 0, 1, 6, 2, &patch[0][0][0]), glEnable (GL_MAP2_VERTEX_3), glMapGrid2f (5, 0, 1, 5, 0, 1), glEvalMesh2 (GL_FILL, 0, 5, 0, 5), picture ("mesh2");
  begin_frame (), glBegin (GL_TRIANGLES), glEvalCoord2f (0, 0), glEvalCoord2f (1, 0), glEvalCoord2f (0.5f, 1), glEnd (), picture ("coord2");
  GLint order; glGetMapiv (GL_MAP1_VERTEX_3, GL_ORDER, &order), VAL ("order %d", order);
  GLfloat c[12] = { 0 }; glGetMapfv (GL_MAP1_VERTEX_3, GL_COEFF, c), floats ("coeff", c, 12);
}

static void attrib_stack (void) {
  GLint d;
  glPushAttrib (GL_ALL_ATTRIB_BITS), glGetIntegerv (GL_ATTRIB_STACK_DEPTH, &d), ints ("depth", &d, 1);
  glEnable (GL_BLEND), glEnable (GL_DEPTH_TEST), glColor3f (0.25f, 0.5f, 0.75f), glLineWidth (3), glDepthFunc (GL_GREATER), glClearColor (1, 1, 1, 1);
  glPopAttrib ();
  VAL ("blend %d depth %d", glIsEnabled (GL_BLEND), glIsEnabled (GL_DEPTH_TEST));
  GLfloat f[4]; glGetFloatv (GL_CURRENT_COLOR, f), floats ("color", f, 4);
  glGetFloatv (GL_LINE_WIDTH, f), floats ("width", f, 1);
  glGetFloatv (GL_COLOR_CLEAR_VALUE, f), floats ("clear", f, 4);
  glGetIntegerv (GL_DEPTH_FUNC, &d), VAL ("func %x", d);
  glPushClientAttrib (GL_CLIENT_ALL_ATTRIB_BITS), glEnableClientState (GL_VERTEX_ARRAY), glPixelStorei (GL_UNPACK_ALIGNMENT, 1), glPopClientAttrib ();
  glGetIntegerv (GL_UNPACK_ALIGNMENT, &d), VAL ("align %d array %d", d, glIsEnabled (GL_VERTEX_ARRAY));
  for (int i = 0; i < 20; i++) glPushAttrib (GL_ENABLE_BIT);
  errors ("overflow");
  for (int i = 0; i < 20; i++) glPopAttrib ();
  errors ("underflow");
}

static void arrays (void) {
  static const GLfloat v[] = { -0.8f, -0.8f, 0.8f, -0.8f, 0.8f, 0.8f, -0.8f, 0.8f };
  /* A plane over the corners: a quad cut along either diagonal draws the same. */
  static const GLubyte c[] = { 0, 0, 100, 255, 0, 100, 255, 255, 100, 0, 255, 100 };
  static const GLubyte idx[] = { 0, 1, 2, 3 };
  static const GLuint iidx[] = { 0, 1, 2 };
  glVertexPointer (2, GL_FLOAT, 0, v), glColorPointer (3, GL_UNSIGNED_BYTE, 0, c), glEnableClientState (GL_VERTEX_ARRAY), glEnableClientState (GL_COLOR_ARRAY);
  glDrawArrays (GL_QUADS, 0, 4), picture ("arrays");
  begin_frame (), glDrawElements (GL_QUADS, 4, GL_UNSIGNED_BYTE, idx), picture ("elements");
  begin_frame (), glDrawRangeElements (GL_TRIANGLES, 0, 2, 3, GL_UNSIGNED_INT, iidx), picture ("range");
  begin_frame (), glBegin (GL_TRIANGLE_FAN); for (int i = 0; i < 4; i++) glArrayElement (i); glEnd (), picture ("arrayelement");
  const GLint first[] = { 0, 1 }; const GLsizei count[] = { 3, 3 };
  begin_frame (), glMultiDrawArrays (GL_TRIANGLES, first, count, 2), picture ("multi");
  const GLvoid *ptrs[] = { idx, idx + 1 };
  begin_frame (), glMultiDrawElements (GL_TRIANGLES, count, GL_UNSIGNED_BYTE, ptrs, 2), picture ("multielements");
  GLvoid *got; glGetPointerv (GL_VERTEX_ARRAY_POINTER, &got), VAL ("pointer %d", got == (const GLvoid *) v);
  static const GLfloat inter[] = { 1, 0, 1, -0.5f, -0.5f, 0, 0, 1, 1, 0.5f, -0.5f, 0, 1, 1, 0, 0, 0.5f, 0 };
  glDisableClientState (GL_COLOR_ARRAY), begin_frame (), glInterleavedArrays (GL_C3F_V3F, 0, inter), glDrawArrays (GL_TRIANGLES, 0, 3), picture ("interleaved");
}

static void buffers (void) {
  static const GLfloat v[] = { -0.8f, -0.8f, 0.8f, -0.8f, 0, 0.8f };
  GLuint b[2];
  GLint size, mapped;
  glGenBuffers (2, b), VAL ("is %d", glIsBuffer (b[0]));
  glBindBuffer (GL_ARRAY_BUFFER, b[0]), glBufferData (GL_ARRAY_BUFFER, sizeof v, NULL, GL_STATIC_DRAW), glBufferSubData (GL_ARRAY_BUFFER, 0, sizeof v, v);
  VAL ("is_bound %d", glIsBuffer (b[0]));
  glGetBufferParameteriv (GL_ARRAY_BUFFER, GL_BUFFER_SIZE, &size), ints ("size", &size, 1);
  glVertexPointer (2, GL_FLOAT, 0, 0), glEnableClientState (GL_VERTEX_ARRAY), glDrawArrays (GL_TRIANGLES, 0, 3), picture ("vbo");
  float back[6] = { 0 }; glGetBufferSubData (GL_ARRAY_BUFFER, 0, sizeof back, back), floats ("back", back, 6);
  float *m = glMapBuffer (GL_ARRAY_BUFFER, GL_READ_WRITE);
  VAL ("map %d", m != NULL);
  if (m) m[5] = 0.2f, glGetBufferParameteriv (GL_ARRAY_BUFFER, GL_BUFFER_MAPPED, &mapped), ints ("mapped", &mapped, 1), VAL ("unmap %d", glUnmapBuffer (GL_ARRAY_BUFFER));
  begin_frame (), glDrawArrays (GL_TRIANGLES, 0, 3), picture ("after_map");
  static const GLushort e[] = { 0, 1, 2 };
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, b[1]), glBufferData (GL_ELEMENT_ARRAY_BUFFER, sizeof e, e, GL_DYNAMIC_DRAW), begin_frame (), glDrawElements (GL_TRIANGLES, 3, GL_UNSIGNED_SHORT, 0), picture ("ebo");
  glDeleteBuffers (2, b), VAL ("deleted %d", glIsBuffer (b[0]));
}

static void pbo (void) {
  GLuint b, t;
  make ();
  glGenBuffers (1, &b), glBindBuffer (GL_PIXEL_UNPACK_BUFFER, b), glBufferData (GL_PIXEL_UNPACK_BUFFER, sizeof image, image, GL_STREAM_DRAW);
  errors ("bind");
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 8, 8, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0), glBindBuffer (GL_PIXEL_UNPACK_BUFFER, 0);
  glEnable (GL_TEXTURE_2D), quad (-1, -1, 1, 1), picture ("unpack");
  glDisable (GL_TEXTURE_2D), glBindBuffer (GL_PIXEL_PACK_BUFFER, b), glBufferData (GL_PIXEL_PACK_BUFFER, 16, NULL, GL_STREAM_READ);
  glReadPixels (4, 4, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, 0);
  GLubyte got[16] = { 0 };
  glGetBufferSubData (GL_PIXEL_PACK_BUFFER, 0, 16, got), VAL ("pack %d %d %d %d", got[0], got[1], got[2], got[3]);
  glBindBuffer (GL_PIXEL_PACK_BUFFER, 0), glDeleteBuffers (1, &b);
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "raster", raster }, { "bitmap", bitmaps }, { "copypixels", copy_pixels }, { "transfer", transfer }, { "readformats", read_formats }, { "accum", accum },
    { "selection", selection }, { "feedback", feedback }, { "feedbackkinds", feedback_kinds }, { "evaluators", evaluators }, { "attribstack", attrib_stack }, { "arrays", arrays }, { "buffers", buffers }, { "pbo", pbo } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
