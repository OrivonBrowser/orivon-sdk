/* After a glBitmap that glFlush draws, the next draw raises GL_INVALID_OPERATION (and so does glutStrokeCharacter
 * after glutBitmapCharacter): Mesa raises nothing. Cause not traced, in gl4es' blit. */
#include <GL/gl.h>
#include <GL/freeglut.h>
#include <stdio.h>
#define E(w) printf("%s %04x\n", w, glGetError())
static const GLubyte bm[8] = {255,255,255,255,255,255,255,255};
static void line(const char *w) { glBegin(GL_LINE_STRIP); glVertex2f(0,0); glVertex2f(.5,.5); glVertex2f(.5,0); glEnd(); E(w); }
static void bitmap(void) { glRasterPos2f(-.5,0); glBitmap(8,8,0,0,9,0,bm); }
int main(int argc, char **argv) {
  glutInit(&argc, argv); glutInitDisplayMode(GLUT_RGBA|GLUT_DOUBLE|GLUT_DEPTH); glutInitWindowSize(32,32); glutCreateWindow("s");
  line("plain"); bitmap(); line("after-bitmap"); bitmap(); glFlush(); line("after-bitmap-flush"); bitmap(); line("x2"); line("x3");
  bitmap(); glBegin(GL_TRIANGLES); glVertex2f(0,0); glVertex2f(1,0); glVertex2f(0,1); glEnd(); E("tri");
  bitmap(); glColor3f(1,0,0); line("color"); 
  puts("done"); return 0;
}
