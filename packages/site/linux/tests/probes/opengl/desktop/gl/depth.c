#define GL_GLEXT_PROTOTYPES
#include "probe.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static GLuint prog (void) {
  const char *vs = "attribute vec3 position; attribute vec3 normal; uniform mat4 m; varying vec4 c; void main(){ c = vec4(normal*0.5+0.5,1.0); gl_Position = m*vec4(position,1.0); }";
  const char *fs = "varying vec4 c; void main(){ gl_FragColor = c; }";
  GLuint p = glCreateProgram (), v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER);
  glShaderSource (v, 1, &vs, 0), glCompileShader (v), glShaderSource (f, 1, &fs, 0), glCompileShader (f);
  glAttachShader (p, v), glAttachShader (p, f), glBindAttribLocation (p, 0, "position"), glBindAttribLocation (p, 1, "normal"), glLinkProgram (p), glUseProgram (p);
  return p;
}
static int mesh (int n, float **pos) {
  int count = n * n * 6, k = 0;
  float *d = *pos = malloc (sizeof (float) * 3 * count);
  static const int q[6][2] = { { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 0 }, { 1, 1 }, { 0, 1 } };
  for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) for (int t = 0; t < 6; t++) {
    float a = (float) (i + q[t][0]) / n * 6.2831853f, b = (float) (j + q[t][1]) / n * 3.1415926f;
    d[k++] = sinf (b) * cosf (a), d[k++] = cosf (b), d[k++] = sinf (b) * sinf (a);
  }
  return count;
}
static unsigned char ref[32 * 32 * 4], now[32 * 32 * 4];
static void report (const char *tag) {
  glReadPixels (0, 0, 32, 32, GL_RGBA, GL_UNSIGNED_BYTE, now);
  int diff = 0, lit = 0;
  for (int i = 0; i < 32 * 32; i++) {
    lit += now[i * 4] + now[i * 4 + 1] + now[i * 4 + 2] > 0;
    for (int k = 0; k < 3; k++) if (abs (now[i * 4 + k] - ref[i * 4 + k]) > 6) { diff++; break; }
  }
  printf ("VAL %s lit>%d differs>%d error %x\n", tag, lit, diff, glGetError ());
}
static void depth (void) {
GLuint p = prog ();
  /* perspective with near 2, far 10, the sphere at distance 4 */
  float f = 2.414f, m[16] = { f,0,0,0, 0,f,0,0, 0,0,-12.f/8,-1, 0,0,-4*-12.f/8 - 40.f/8, 4 };
  glUniformMatrix4fv (glGetUniformLocation (p, "m"), 1, 0, m);
  glEnable (GL_DEPTH_TEST); glClearColor (0, 0, 0, 1); glViewport (0, 0, 32, 32);
  for (int size = 8; size <= 200; size *= 5) {
    float *pos; int count = mesh (size, &pos); char tag[64];
#define DRAW glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT); glEnableVertexAttribArray (0); glEnableVertexAttribArray (1);
    DRAW glVertexAttribPointer (0, 3, GL_FLOAT, 0, 0, pos), glVertexAttribPointer (1, 3, GL_FLOAT, 0, 0, pos); glDrawArrays (GL_TRIANGLES, 0, count);
    glReadPixels (0, 0, W, W, GL_RGBA, GL_UNSIGNED_BYTE, ref); sprintf (tag, "client%d", size); report (tag);
    GLuint b[2]; glGenBuffers (2, b);
    for (int k = 0; k < 2; k++) { glBindBuffer (GL_ARRAY_BUFFER, b[k]), glBufferData (GL_ARRAY_BUFFER, count * 12, pos, GL_STATIC_DRAW), glVertexAttribPointer (k, 3, GL_FLOAT, 0, 0, 0); }
    glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT); glDrawArrays (GL_TRIANGLES, 0, count); sprintf (tag, "vbo2_%d", size); report (tag);
    glBindBuffer (GL_ARRAY_BUFFER, b[0]); glBufferData (GL_ARRAY_BUFFER, count * 24, 0, GL_STATIC_DRAW);
    glBufferSubData (GL_ARRAY_BUFFER, 0, count * 12, pos); glBufferSubData (GL_ARRAY_BUFFER, count * 12, count * 12, pos);
    glVertexAttribPointer (0, 3, GL_FLOAT, 0, 0, 0), glVertexAttribPointer (1, 3, GL_FLOAT, 0, 0, (void *) (size_t) (count * 12));
    glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT); glDrawArrays (GL_TRIANGLES, 0, count); sprintf (tag, "vbosplit_%d", size); report (tag);
    glBindBuffer (GL_ARRAY_BUFFER, 0); free (pos);
  }
  }
int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "depth", depth } };
  return probe_main (argc, argv, cases, 1, 0);
}
