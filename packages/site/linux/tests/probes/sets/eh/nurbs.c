// A program that uses GLU's NURBS, C++ that throws, links with `pkg-config glu` alone in the build with exceptions.
#include <GL/glu.h>
#include <stdio.h>
int main(void) {
  GLUnurbs *n = gluNewNurbsRenderer();
  printf("%sok libgl-glu-nurbs-links\n", n ? "" : "not ");
  gluDeleteNurbsRenderer(n);
  return 0;
}
