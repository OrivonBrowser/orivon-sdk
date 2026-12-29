/* A GLUT_SINGLE program draws and calls glFlush: its picture must show, as under X (red with a green square). */
#include <GL/freeglut.h>
#include <stdio.h>
static void display(void) { glClearColor(1,0,0,1); glClear(GL_COLOR_BUFFER_BIT); glColor3f(0,1,0); glRectf(-.5,-.5,.5,.5); glFlush(); printf("shown\n"); fflush(stdout); }
/* With "idle": the drawing is done outside the display callback, and shown by glutSwapBuffers alone. */
static void nothing(void) {}
static int drawn;
static void idle(void) { if (++drawn == 2000) { display(); glutSwapBuffers(); } }
int main(int argc, char **argv) { glutInit(&argc, argv); glutInitDisplayMode(GLUT_SINGLE|GLUT_RGB); glutInitWindowSize(200,150); glutCreateWindow("single"); glutDisplayFunc(argc > 1 ? nothing : display); if (argc > 1) glutIdleFunc(idle); glutMainLoop(); return 0; }
