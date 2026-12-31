/* glut-rest: GLUT's error, warning and context callbacks, the modifiers of keys and presses, and the swap interval. It
   ends with the key q. */
#include <GL/freeglut.h>
#include <stdarg.h>
#include <stdio.h>
#include <time.h>
static int contexts, held, two, frames, interval = -1; static double from;
static double now (void) { struct timespec t; clock_gettime (CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static void on_error (const char *f, va_list a) { char s[300]; vsnprintf (s, sizeof s, f, a); printf ("VAL error: %s\n", s); }
static void on_warning (const char *f, va_list a) { char s[300]; vsnprintf (s, sizeof s, f, a); printf ("VAL warning: %s\n", s); }
static void on_context (void) { printf ("VAL context %d, version there %d\n", ++contexts, glGetString (GL_VERSION) != NULL); }
static void draw (void) {
  glClearColor (0, frames % 2, 0.4f, 1); glClear (GL_COLOR_BUFFER_BIT); glutSwapBuffers ();
  if (interval < 0) return;
  if (frames++ == 0) from = now ();
  if (frames < 60) { glutPostRedisplay (); return; }
  double each = (now () - from) / 59 * 1000;
  printf ("each frame %.1f ms at interval %d\n", each, interval);
  printf ("VAL interval %d: 60 frames drawn\n", interval);
  interval = -1;
}
static void swap (int n) {
#ifdef GLUT_HAS_SWAP
  glutSwapInterval (n);
#endif
  interval = n; frames = 0; glutPostRedisplay ();
}
static void key (unsigned char c, int x, int y) {
  if (c == 'h') { held++; return; }
  if (c == 'e') { printf ("VAL held key %s\n", held > 5 ? "repeats" : held == 1 ? "comes once" : "comes a few times"); held = 0; return; }
  if (c == 'i') { glutIgnoreKeyRepeat (1); return; }
  if (c == '1' || c == '0') { swap (c - '0'); return; }
  printf ("VAL key %d modifiers %d in window %d\n", c, glutGetModifiers (), glutGetWindow ()); if (c == 'q') { printf ("done\n"); glutLeaveMainLoop (); }
}
static void special (int c, int x, int y) { if (c < 112) printf ("VAL special %d modifiers %d\n", c, glutGetModifiers ()); }
static void mouse (int b, int s, int x, int y) { printf ("VAL button %d %s modifiers %d\n", b, s == GLUT_DOWN ? "down" : "up", glutGetModifiers ()); }
static void wheel (int w, int way, int x, int y) { printf ("VAL wheel %d way %d modifiers %d\n", w, way, glutGetModifiers ()); }
/* The program works in the first window while the person types in the second. */
static void elsewhere (int v) { glutSetWindow (two); glutTimerFunc (20, elsewhere, 0); }
static void plain_draw (void) { glClear (GL_COLOR_BUFFER_BIT); glutSwapBuffers (); }
static void buttons (int b, int s, int x, int y) { if (b > 2 && s == GLUT_DOWN) printf ("VAL notch as button %d\n", b); }
static void turn (unsigned char c, int x, int y) { if (c == 'w') { glutMouseWheelFunc (NULL); glutMouseFunc (buttons); return; } key (c, x, y); }
int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  printf ("CASE glut-rest\n");
  glutInitErrorFunc (on_error); glutInitWarningFunc (on_warning);
  glutInitContextFunc (on_context);   /* too early, which is an error */
  glutInit (&argc, argv); glutInitContextFunc (on_context); glutInitDisplayMode (GLUT_RGBA | GLUT_DOUBLE); glutInitWindowSize (400, 300);
  two = glutCreateWindow ("under"); glutDisplayFunc (plain_draw);
  int a = glutCreateWindow ("one"); glutDisplayFunc (draw); glutKeyboardFunc (turn); glutMouseWheelFunc (wheel); glutSpecialFunc (special); glutMouseFunc (mouse);
  glutSetOption (GLUT_ACTION_ON_WINDOW_CLOSE, GLUT_ACTION_CONTINUE_EXECUTION);
  glutGet (9999); glutGetModifiers (); glutSetOption (9999, 1);
  glutTimerFunc (20, elsewhere, 0);
  printf ("VAL window %d\n", a); printf ("ready\n");
  glutMainLoop ();
  return 0;
}
