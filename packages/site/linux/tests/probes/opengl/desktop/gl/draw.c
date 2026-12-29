/* Flat shading, smooth points of one pixel and of more. */
#include "probe.h"

static void flat (void) {
  glShadeModel (GL_FLAT);
  glBegin (GL_TRIANGLES);
  glColor3f (1, 0, 0), glVertex2f (-1, -1), glColor3f (0, 1, 0), glVertex2f (1, -1), glColor3f (0, 0, 1), glVertex2f (1, 1);
  glEnd ();
  glBegin (GL_QUADS);
  glColor3f (1, 0, 0), glVertex2f (-1, 0), glColor3f (0, 1, 0), glVertex2f (-.2f, 0), glColor3f (1, 1, 0), glVertex2f (-.2f, 1), glColor3f (0, 1, 1), glVertex2f (-1, 1);
  glEnd ();
  picture ("flat");
  glShadeModel (GL_SMOOTH);
}

/* The star field: points at whole window coordinates, size 1, GL_POINT_SMOOTH on. */
static void points (void) {
  glMatrixMode (GL_PROJECTION), glLoadIdentity (), glOrtho (0, W, 0, H, -1, 1), glMatrixMode (GL_MODELVIEW);
  glEnable (GL_POINT_SMOOTH);
  glBegin (GL_POINTS);
  for (int i = 2; i < W; i += 4)
    for (int j = 2; j < H; j += 4) glColor3f (1, 1, 1), glVertex2i (i, j);
  glEnd ();
  unsigned char px[W * H * 4];
  glReadPixels (0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
  int lit = 0;
  for (int i = 0; i < W * H; i++) lit += px[i * 4] > 40;
  lit = 0;
  for (int i = 2; i < W; i += 4) for (int j = 2; j < H; j += 4) lit += px[(j * W + i) * 4] > 40 || px[(j * W + i - 1) * 4] > 40 || px[((j - 1) * W + i) * 4] > 40 || px[((j - 1) * W + i - 1) * 4] > 40;
  VAL ("size1 points seen %d", lit);
  glClear (GL_COLOR_BUFFER_BIT), glPointSize (9);
  glBegin (GL_POINTS), glVertex2i (16, 16), glEnd ();
  glReadPixels (0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
  VAL ("round corner %d middle %d", px[(12 * W + 12) * 4] > 128, px[(16 * W + 16) * 4] > 128);
  glClear (GL_COLOR_BUFFER_BIT), glEnable (GL_POINT_SPRITE), glTexEnvi (GL_POINT_SPRITE, GL_COORD_REPLACE, GL_TRUE);
  glBegin (GL_POINTS), glVertex2i (16, 16), glEnd ();
  glReadPixels (0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
  VAL ("sprite corner %d", px[(12 * W + 12) * 4] > 128);
  int n = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) if (px[(y * W + x) * 4] > 128) { n++; x0 = x < x0 ? x : x0; x1 = x > x1 ? x : x1; y0 = y < y0 ? y : y0; y1 = y > y1 ? y : y1; }
  printf ("note sprite %d in %d..%d %d..%d size-enabled %d %d\n", n, x0, x1, y0, y1, glIsEnabled (GL_POINT_SPRITE), glIsEnabled (GL_POINT_SMOOTH));
  glDisable (GL_POINT_SPRITE), glDisable (GL_POINT_SMOOTH), glPointSize (1);
  glMatrixMode (GL_PROJECTION), glLoadIdentity (), glMatrixMode (GL_MODELVIEW);
}

static void srgb (void) {
  glEnable (0x8DB9);
  VAL ("enabled %d", glIsEnabled (0x8DB9));
  errors ("enable");
  glDisable (0x8DB9);
  VAL ("enabled %d", glIsEnabled (0x8DB9));
}

/* Rows of a longer row, at an alignment that pads them. */
static void one (GLint internal, GLenum format, int channels, int align, const char *tag) {
  static GLubyte px[1024];
  int stride = (5 * channels + align - 1) / align * align;
  memset (px, 0x80, sizeof px);
  for (int y = 0; y < 3; y++)
    for (int x = 0; x < 3 * channels; x++) px[y * stride + x] = (GLubyte) (40 + y * 70 + x * 5);
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glPixelStorei (GL_UNPACK_ALIGNMENT, align), glPixelStorei (GL_UNPACK_ROW_LENGTH, 5);
  glTexImage2D (GL_TEXTURE_2D, 0, internal, 3, 3, 0, format, GL_UNSIGNED_BYTE, px);
  glColor3f (1, 1, 1), glEnable (GL_TEXTURE_2D), glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1);
  picture (tag);
  glTexSubImage2D (GL_TEXTURE_2D, 0, 0, 0, 3, 3, format, GL_UNSIGNED_BYTE, px);
  glClear (GL_COLOR_BUFFER_BIT), quad (-1, -1, 1, 1);
  picture (tag);
  glDisable (GL_TEXTURE_2D), glDeleteTextures (1, &t);
  glPixelStorei (GL_UNPACK_ALIGNMENT, 4), glPixelStorei (GL_UNPACK_ROW_LENGTH, 0);
}
static void rows (void) {
  one (0x8C43, GL_RGBA, 4, 8, "srgb");
  one (GL_RGB, GL_RGB, 3, 4, "rgb");
  one (GL_LUMINANCE, GL_LUMINANCE, 1, 4, "lum");
}
static void copied (void) {
  static const GLubyte mask[] = { 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff };
  glPixelStorei (GL_UNPACK_ALIGNMENT, 1);
  glColor3f (1, 1, 1), glWindowPos2i (0, 0), glBitmap (8, 8, 0, 0, 0, 0, mask);
  glWindowPos2i (16, 16), glCopyPixels (0, 0, 8, 8, GL_COLOR);
  picture ("copied");
  glPixelStorei (GL_UNPACK_ALIGNMENT, 4);
}

static const struct probe_case cases[] = { { "flat", flat }, { "points", points }, { "srgb", srgb }, { "rows", rows }, { "copied", copied } };
int main (int argc, char **argv) { return probe_main (argc, argv, cases, 5, NULL); }
