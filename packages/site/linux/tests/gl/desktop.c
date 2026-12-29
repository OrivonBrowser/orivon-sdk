/* Desktop OpenGL 2.1 as old programs write it: the gears of glxgears, client arrays, a texture with the fixed
 * pipeline and a GLSL 1.20 shader. Built against Mesa on Linux and against libGL for a tab; the lines must agree. */
#define GL_GLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GL/gl.h>
#include <GL/glext.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define W 64
#define H 64

static void picture (const char *name) {
  static unsigned char px[W * H * 4];
  memset (px, 7, sizeof px);
  glReadPixels (0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
  printf ("PICTURE %s ", name);
  for (int i = 0; i < W * H * 4; i++) printf ("%02x", px[i]);
  printf ("\n");
  GLenum e = glGetError ();
  if (e) printf ("error %04x after %s\n", e, name);
}

static void gear (float inner, float outer, float width, int teeth, float depth) {
  float r0 = inner, r1 = outer - depth / 2, r2 = outer + depth / 2, da = 2 * (float) M_PI / teeth / 4;
  glShadeModel (GL_FLAT);
  glNormal3f (0, 0, 1);
  glBegin (GL_QUAD_STRIP);
  for (int i = 0; i <= teeth; i++) {
    float a = i * 2 * (float) M_PI / teeth;
    glVertex3f (r0 * cosf (a), r0 * sinf (a), width / 2);
    glVertex3f (r1 * cosf (a), r1 * sinf (a), width / 2);
    glVertex3f (r0 * cosf (a), r0 * sinf (a), width / 2);
    glVertex3f (r1 * cosf (a + 3 * da), r1 * sinf (a + 3 * da), width / 2);
  }
  glEnd ();
  glBegin (GL_QUADS);
  for (int i = 0; i < teeth; i++) {
    float a = i * 2 * (float) M_PI / teeth;
    glVertex3f (r1 * cosf (a), r1 * sinf (a), width / 2);
    glVertex3f (r2 * cosf (a + da), r2 * sinf (a + da), width / 2);
    glVertex3f (r2 * cosf (a + 2 * da), r2 * sinf (a + 2 * da), width / 2);
    glVertex3f (r1 * cosf (a + 3 * da), r1 * sinf (a + 3 * da), width / 2);
  }
  glEnd ();
  glShadeModel (GL_SMOOTH);
  glBegin (GL_QUAD_STRIP);
  for (int i = 0; i <= teeth; i++) {
    float a = i * 2 * (float) M_PI / teeth;
    glNormal3f (-cosf (a), -sinf (a), 0);
    glVertex3f (r0 * cosf (a), r0 * sinf (a), -width / 2);
    glVertex3f (r0 * cosf (a), r0 * sinf (a), width / 2);
  }
  glEnd ();
}

int main (void) {
  PFNEGLGETPLATFORMDISPLAYEXTPROC get = (PFNEGLGETPLATFORMDISPLAYEXTPROC) eglGetProcAddress ("eglGetPlatformDisplayEXT");
  EGLDisplay dpy = get (0x31DD, EGL_DEFAULT_DISPLAY, NULL);
  EGLint major, minor, n;
  if (!eglInitialize (dpy, &major, &minor) || !eglBindAPI (EGL_OPENGL_API)) return 2;
  EGLConfig config;
  const EGLint want[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_DEPTH_SIZE, 24, EGL_NONE };
  if (!eglChooseConfig (dpy, want, &config, 1, &n) || n != 1) return 3;
  const EGLint size[] = { EGL_WIDTH, W, EGL_HEIGHT, H, EGL_NONE };
  EGLSurface surface = eglCreatePbufferSurface (dpy, config, size);
  EGLContext ctx = eglCreateContext (dpy, config, EGL_NO_CONTEXT, NULL);
  if (!ctx || !eglMakeCurrent (dpy, surface, surface, ctx)) return 4;

  glViewport (0, 0, W, H);
  glClearColor (0.1f, 0.2f, 0.3f, 1);
  glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  picture ("clear");

  const GLfloat light[] = { 5, 5, 10, 0 }, red[] = { 0.8f, 0.1f, 0, 1 }, green[] = { 0, 0.8f, 0.2f, 1 };
  glLightfv (GL_LIGHT0, GL_POSITION, light);
  glEnable (GL_CULL_FACE), glEnable (GL_LIGHTING), glEnable (GL_LIGHT0), glEnable (GL_DEPTH_TEST), glEnable (GL_NORMALIZE);
  GLuint lists = glGenLists (2);
  glNewList (lists, GL_COMPILE);
  glMaterialfv (GL_FRONT, GL_AMBIENT_AND_DIFFUSE, red);
  gear (1, 4, 1, 20, 0.7f);
  glEndList ();
  glNewList (lists + 1, GL_COMPILE);
  glMaterialfv (GL_FRONT, GL_AMBIENT_AND_DIFFUSE, green);
  gear (0.5f, 2, 2, 10, 0.7f);
  glEndList ();
  glMatrixMode (GL_PROJECTION);
  glLoadIdentity ();
  glFrustum (-1, 1, -1, 1, 5, 60);
  glMatrixMode (GL_MODELVIEW);
  glLoadIdentity ();
  glTranslatef (0, 0, -40);
  glRotatef (20, 1, 0, 0), glRotatef (30, 0, 1, 0);
  glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glPushMatrix (), glTranslatef (-3, -2, 0), glCallList (lists), glPopMatrix ();
  glPushMatrix (), glTranslatef (3.1f, -2, 0), glRotatef (-9, 0, 0, 1), glCallList (lists + 1), glPopMatrix ();
  picture ("gears");
  glDeleteLists (lists, 2);
  glDisable (GL_LIGHTING), glDisable (GL_DEPTH_TEST), glDisable (GL_CULL_FACE);

  glMatrixMode (GL_PROJECTION), glLoadIdentity ();
  glMatrixMode (GL_MODELVIEW), glLoadIdentity ();
  const GLfloat where[] = { -0.9f, -0.9f, 0.9f, -0.9f, 0, 0.9f }, colour[] = { 1, 0, 0, 0, 1, 0, 0, 0, 1 };
  glClear (GL_COLOR_BUFFER_BIT);
  glEnableClientState (GL_VERTEX_ARRAY), glEnableClientState (GL_COLOR_ARRAY);
  glVertexPointer (2, GL_FLOAT, 0, where), glColorPointer (3, GL_FLOAT, 0, colour);
  glDrawArrays (GL_TRIANGLES, 0, 3);
  glDisableClientState (GL_VERTEX_ARRAY), glDisableClientState (GL_COLOR_ARRAY);
  picture ("arrays");

  const unsigned char texels[] = { 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255 };
  GLuint tex;
  glGenTextures (1, &tex), glBindTexture (GL_TEXTURE_2D, tex);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 2, 2, 0, GL_BGRA, GL_UNSIGNED_BYTE, texels);
  glEnable (GL_TEXTURE_2D), glColor3f (1, 1, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  glBegin (GL_TRIANGLE_STRIP);
  glTexCoord2f (0, 0), glVertex2f (-1, -1);
  glTexCoord2f (1, 0), glVertex2f (1, -1);
  glTexCoord2f (0, 1), glVertex2f (-1, 1);
  glTexCoord2f (1, 1), glVertex2f (1, 1);
  glEnd ();
  picture ("texture");
  glDisable (GL_TEXTURE_2D);

  const char *vs = "#version 120\nvarying vec2 at; void main () { at = gl_Vertex.xy; gl_Position = gl_ModelViewProjectionMatrix * gl_Vertex; }";
  const char *fs = "#version 120\nvarying vec2 at; uniform float k; void main () { gl_FragColor = vec4 (at * 0.5 + 0.5, k, 1.0); }";
  GLuint v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram ();
  glShaderSource (v, 1, &vs, NULL), glShaderSource (f, 1, &fs, NULL), glCompileShader (v), glCompileShader (f);
  glAttachShader (p, v), glAttachShader (p, f), glLinkProgram (p);
  GLint ok = 0;
  glGetProgramiv (p, GL_LINK_STATUS, &ok);
  printf ("linked %d\n", ok);
  glUseProgram (p), glUniform1f (glGetUniformLocation (p, "k"), 0.5f);
  glRectf (-0.8f, -0.8f, 0.8f, 0.8f);
  picture ("shader");
  printf ("done\n");
  return 0;
}
