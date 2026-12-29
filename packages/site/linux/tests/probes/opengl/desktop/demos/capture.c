/* Linked into a GLUT program with --wrap: the picture of its first displayed frame, printed, and the program ends. The
 * same object on Linux and in a tab, so the two can be compared. CAPTURE_FRAME names a later frame. */
#include <GL/glut.h>
#include <stdio.h>
#include <stdlib.h>

void __real_glutSwapBuffers (void);
void __real_glFlush (void);
int __real_glutCreateWindow (const char *title);

static int frames;

static void capture (void) {
  const char *which = getenv ("CAPTURE_FRAME");
  if (++frames < (which ? atoi (which) : 1)) return;
  GLint v[4];
  glGetIntegerv (GL_VIEWPORT, v);
  int w = glutGet (GLUT_WINDOW_WIDTH), h = glutGet (GLUT_WINDOW_HEIGHT);
  static unsigned char px[2048 * 2048 * 4];
  const char *size = getenv ("CAPTURE_SIZE");
  if (size && atoi (size) != w) return; /* the window has not yet its size */
  if (w > 2048 || h > 2048 || w < 16 || h < 16) w = h = 300;
  glPixelStorei (GL_PACK_ALIGNMENT, 1);
  glReadPixels (0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, px);
  printf ("CASE frame\nVAL size %d %d\n", w, h);
  for (int y = 0; y < 32; y++) {
    for (int x = 0; x < 32; x++) { /* two lines a row: the console of a tab cuts a long line */
      if (x % 16 == 0) printf ("PICTURE frame ");
      for (int k = 0; k < 3; k++) printf ("%02x", px[((size_t) (y * h / 32 + h / 64) * w + x * w / 32 + w / 64) * 4 + k]);
      if (x % 16 == 15) printf ("\n");
    }
  }
  GLenum e = glGetError ();
  if (e) printf ("VAL error %04x\n", e);
  printf ("done\n");
  fflush (stdout);
  _Exit (0);
}

/* CAPTURE_SIZE: the window is made at the size a tab gives it, which is its whole output, so that the program's own
 * reshape has run before its first frame on Linux too. */
int __wrap_glutCreateWindow (const char *title) {
  int w, h;
  const char *size = getenv ("CAPTURE_SIZE");
  setvbuf (stdout, NULL, _IOLBF, 0); /* a line a time: a tab makes a console line of every write */
  if (size && sscanf (size, "%dx%d", &w, &h) == 2) glutInitWindowSize (w, h);
  return __real_glutCreateWindow (title);
}

void __wrap_glutSwapBuffers (void) { capture (); __real_glutSwapBuffers (); }
void __wrap_glFlush (void) { capture (); __real_glFlush (); }
