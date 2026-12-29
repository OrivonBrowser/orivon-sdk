/* Scenes drawn off screen, and questions asked. The same file runs on Linux against Mesa and in a tab: the texts
 * must be equal, the pictures near. */
#define EGL_EGLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define W 32
#define H 32
static EGLDisplay dpy;
static EGLSurface surface;
static EGLContext ctx, second;

static void picture (const char *name) {
  static unsigned char px[W * H * 4];
  memset (px, 7, sizeof px);
  glReadPixels (0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
  printf ("PICTURE %s ", name);
  for (int i = 0; i < W * H * 4; i++) printf ("%02x", px[i]);
  printf ("\n");
}
static void errors (const char *where) {
  GLenum e = glGetError ();
  if (e) printf ("error %04x after %s\n", e, where);
}
static GLuint shader (GLenum type, const char *source) {
  GLuint s = glCreateShader (type);
  glShaderSource (s, 1, &source, NULL);
  glCompileShader (s);
  GLint ok = 0;
  glGetShaderiv (s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[512];
    glGetShaderInfoLog (s, sizeof log, NULL, log);
    printf ("shader: %s\n", log);
  }
  return s;
}
static GLuint program (const char *vs, const char *fs) {
  GLuint p = glCreateProgram (), v = shader (GL_VERTEX_SHADER, vs), f = shader (GL_FRAGMENT_SHADER, fs);
  glAttachShader (p, v), glAttachShader (p, f);
  glBindAttribLocation (p, 0, "pos");
  glLinkProgram (p);
  GLint ok = 0;
  glGetProgramiv (p, GL_LINK_STATUS, &ok);
  printf ("linked %d\n", ok);
  glDeleteShader (v), glDeleteShader (f);
  return p;
}
static const char *vs_flat = "attribute vec2 pos; uniform float scale; void main () { gl_Position = vec4 (pos * scale, 0.0, 1.0); }";
static const char *fs_flat = "precision mediump float; uniform vec4 color[3]; uniform int which; void main () { gl_FragColor = which == 0 ? color[0] : which == 1 ? color[1] : color[2]; }";
static const char *vs_tex = "#version 300 es\nlayout(location=0) in vec2 pos; out vec2 uv; void main () { uv = pos * 0.5 + 0.5; gl_Position = vec4 (pos, 0.0, 1.0); }";
static const char *fs_tex = "#version 300 es\nprecision mediump float; uniform sampler2D tex; in vec2 uv; out vec4 o; void main () { o = texture (tex, uv); }";
static const char *vs_inst = "#version 300 es\nlayout(location=0) in vec2 pos; layout(location=1) in vec2 shift; void main () { gl_Position = vec4 (pos * 0.2 + shift, 0.0, 1.0); }";
static const char *fs_block = "#version 300 es\nprecision mediump float; layout(std140) uniform Paint { vec4 paint; }; out vec4 o; void main () { o = paint; }";

static const GLfloat triangle[] = { -1, -1, 1, -1, 0, 1 };
static const GLfloat quad[] = { -1, -1, 1, -1, -1, 1, 1, 1 };

static void init (void) {
  PFNEGLGETPLATFORMDISPLAYEXTPROC get = (PFNEGLGETPLATFORMDISPLAYEXTPROC) eglGetProcAddress ("eglGetPlatformDisplayEXT");
  dpy = get (0x31DD, EGL_DEFAULT_DISPLAY, NULL);
  EGLint major, minor, n;
  if (!eglInitialize (dpy, &major, &minor)) exit (2);
  EGLConfig config;
  const EGLint want[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_DEPTH_SIZE, 24, EGL_NONE };
  if (!eglChooseConfig (dpy, want, &config, 1, &n) || n != 1) exit (3);
  const EGLint size[] = { EGL_WIDTH, W, EGL_HEIGHT, H, EGL_NONE };
  surface = eglCreatePbufferSurface (dpy, config, size);
  const EGLint version[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
  ctx = eglCreateContext (dpy, config, EGL_NO_CONTEXT, version);
  second = eglCreateContext (dpy, config, ctx, version);
  if (!ctx || !second || !eglMakeCurrent (dpy, surface, surface, ctx)) exit (4);
  GLint view[4];
  glGetIntegerv (GL_VIEWPORT, view);
  printf ("viewport %d %d %d %d\n", view[0], view[1], view[2], view[3]);
}

static void clears (void) {
  glClearColor (0.2f, 0.4f, 0.6f, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  glEnable (GL_SCISSOR_TEST);
  glScissor (4, 2, 10, 20);
  glClearColor (1, 0, 0, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  glDisable (GL_SCISSOR_TEST);
  printf ("scissor %d\n", glIsEnabled (GL_SCISSOR_TEST));
  picture ("clear");
  errors ("clear");
}

static GLuint flat;
static void buffers (void) {
  GLuint b;
  flat = program (vs_flat, fs_flat);
  glUseProgram (flat);
  GLint scale = glGetUniformLocation (flat, "scale"), color = glGetUniformLocation (flat, "color[0]"), which = glGetUniformLocation (flat, "which");
  printf ("uniforms %d %d %d %d\n", scale >= 0, color >= 0, which >= 0, glGetUniformLocation (flat, "none"));
  GLfloat colors[12] = { 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1 };
  glUniform1f (scale, 0.8f);
  glUniform4fv (color, 3, colors);
  glUniform1i (which, 1);
  glGenBuffers (1, &b);
  glBindBuffer (GL_ARRAY_BUFFER, b);
  glBufferData (GL_ARRAY_BUFFER, sizeof triangle, triangle, GL_STATIC_DRAW);
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, 0);
  glEnableVertexAttribArray (0);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawArrays (GL_TRIANGLES, 0, 3);
  picture ("triangle");
  GLfloat got[4];
  glGetUniformfv (flat, color + 2, got);
  printf ("color2 %.2f %.2f %.2f %.2f\n", got[0], got[1], got[2], got[3]);
  GLint size = 0, count = 0;
  glGetBufferParameteriv (GL_ARRAY_BUFFER, GL_BUFFER_SIZE, &size);
  glGetProgramiv (flat, GL_ACTIVE_UNIFORMS, &count);
  printf ("buffer %d uniforms %d\n", size, count);
  /* Which uniform has which index is each driver's own. */
  char found[8][96] = { { 0 } };
  for (int i = 0; i < count && i < 8; i++) {
    char name[64];
    GLint n;
    GLenum type;
    glGetActiveUniform (flat, (GLuint) i, sizeof name, NULL, &n, &type, name);
    snprintf (found[i], sizeof found[i], "uniform %s %d %x", name, n, type);
  }
  for (int done = 0; done < count; done++) { /* by name: the lowest not yet printed */
    int least = -1;
    for (int i = 0; i < count && i < 8; i++)
      if (found[i][0] && (least < 0 || strcmp (found[i], found[least]) < 0)) least = i;
    if (least < 0) break;
    printf ("%s\n", found[least]), found[least][0] = 0;
  }
  /* Mapped: the middle vertex moved. */
  GLfloat *map = glMapBufferRange (GL_ARRAY_BUFFER, 0, sizeof triangle, GL_MAP_WRITE_BIT);
  map[3] = 0.2f;
  glUnmapBuffer (GL_ARRAY_BUFFER);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawArrays (GL_TRIANGLES, 0, 3);
  picture ("mapped");
  glBindBuffer (GL_ARRAY_BUFFER, 0);
  errors ("buffers");
}

static void client_arrays (void) {
  static const GLushort indices[] = { 0, 1, 2, 2, 1, 3 };
  glUseProgram (flat);
  glUniform1i (glGetUniformLocation (flat, "which"), 2);
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, quad);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawElements (GL_TRIANGLES, 6, GL_UNSIGNED_SHORT, indices);
  picture ("client");
  GLuint b;
  glGenBuffers (1, &b);
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, b);
  glBufferData (GL_ELEMENT_ARRAY_BUFFER, sizeof indices, indices, GL_STATIC_DRAW);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawElements (GL_TRIANGLES, 3, GL_UNSIGNED_SHORT, (const void *) 6);
  picture ("client-indexed");
  glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, 0);
  glDeleteBuffers (1, &b);
  errors ("client arrays");
}

static void textures (void) {
  unsigned char texels[4 * 4 * 3 + 16] = { 0 };
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 3; x++) {
      unsigned char *p = texels + y * 12 + x * 3;
      p[0] = (unsigned char) (x * 120), p[1] = (unsigned char) (y * 80), p[2] = 200;
    }
  GLuint t, p = program (vs_tex, fs_tex);
  glGenTextures (1, &t);
  glActiveTexture (GL_TEXTURE1);
  glBindTexture (GL_TEXTURE_2D, t);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGB, 3, 4, 0, GL_RGB, GL_UNSIGNED_BYTE, texels);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  unsigned char white[4] = { 255, 255, 255, 255 };
  glTexSubImage2D (GL_TEXTURE_2D, 0, 1, 1, 1, 1, GL_RGB, GL_UNSIGNED_BYTE, white);
  glUseProgram (p);
  glUniform1i (glGetUniformLocation (p, "tex"), 1);
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, quad);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  picture ("texture");
  GLint filter = 0;
  glGetTexParameteriv (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, &filter);
  printf ("filter %x\n", filter);

  /* Into a texture of 16x16, then that one drawn. */
  GLuint fbo, to;
  glGenTextures (1, &to);
  glActiveTexture (GL_TEXTURE0);
  glBindTexture (GL_TEXTURE_2D, to);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 16, 16, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glGenFramebuffers (1, &fbo);
  glBindFramebuffer (GL_FRAMEBUFFER, fbo);
  glFramebufferTexture2D (GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, to, 0);
  printf ("framebuffer %x\n", glCheckFramebufferStatus (GL_FRAMEBUFFER));
  glViewport (0, 0, 16, 16);
  glDrawArrays (GL_TRIANGLES, 0, 3);
  glBindFramebuffer (GL_FRAMEBUFFER, 0);
  glViewport (0, 0, W, H);
  glUniform1i (glGetUniformLocation (p, "tex"), 0);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  picture ("to-texture");
  GLint bound = 0;
  glGetIntegerv (GL_FRAMEBUFFER_BINDING, &bound);
  printf ("framebuffer bound %d\n", bound);
  glDeleteFramebuffers (1, &fbo);
  errors ("textures");
}

static void es3 (void) {
  static const GLfloat shifts[] = { -0.5f, -0.5f, 0.5f, -0.5f, 0, 0.5f };
  static const GLfloat paint[4] = { 1, 0.5f, 0.25f, 1 };
  GLuint p = program (vs_inst, fs_block), vao, b[2], u;
  glGenVertexArrays (1, &vao);
  glBindVertexArray (vao);
  glGenBuffers (2, b);
  glBindBuffer (GL_ARRAY_BUFFER, b[0]);
  glBufferData (GL_ARRAY_BUFFER, sizeof quad, quad, GL_STATIC_DRAW);
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, 0);
  glEnableVertexAttribArray (0);
  glBindBuffer (GL_ARRAY_BUFFER, b[1]);
  glBufferData (GL_ARRAY_BUFFER, sizeof shifts, shifts, GL_STATIC_DRAW);
  glVertexAttribPointer (1, 2, GL_FLOAT, GL_FALSE, 0, 0);
  glEnableVertexAttribArray (1);
  glVertexAttribDivisor (1, 1);
  glGenBuffers (1, &u);
  glBindBuffer (GL_UNIFORM_BUFFER, u);
  glBufferData (GL_UNIFORM_BUFFER, sizeof paint, paint, GL_STATIC_DRAW);
  glUniformBlockBinding (p, glGetUniformBlockIndex (p, "Paint"), 2);
  glBindBufferBase (GL_UNIFORM_BUFFER, 2, u);
  glUseProgram (p);
  glClearColor (0, 0, 0, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawArraysInstanced (GL_TRIANGLE_STRIP, 0, 4, 3);
  picture ("instanced");
  GLsync sync = glFenceSync (GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
  GLenum waited = glClientWaitSync (sync, GL_SYNC_FLUSH_COMMANDS_BIT, 1000000000ull);
  printf ("fence %d %d\n", waited == GL_ALREADY_SIGNALED || waited == GL_CONDITION_SATISFIED, glIsSync (sync));
  glDeleteSync (sync);
  GLuint query, passed = 7;
  glGenQueries (1, &query);
  glBeginQuery (GL_ANY_SAMPLES_PASSED, query);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  glEndQuery (GL_ANY_SAMPLES_PASSED);
  glGetQueryObjectuiv (query, GL_QUERY_RESULT, &passed);
  printf ("query %u\n", passed);
  /* Through a pixel pack buffer. */
  GLuint pack;
  unsigned char one[4] = { 0 };
  glGenBuffers (1, &pack);
  glBindBuffer (GL_PIXEL_PACK_BUFFER, pack);
  glBufferData (GL_PIXEL_PACK_BUFFER, 4, NULL, GL_STREAM_READ);
  glReadPixels (8, 8, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, 0);
  unsigned char *map = glMapBufferRange (GL_PIXEL_PACK_BUFFER, 0, 4, GL_MAP_READ_BIT);
  memcpy (one, map, 4);
  glUnmapBuffer (GL_PIXEL_PACK_BUFFER);
  glBindBuffer (GL_PIXEL_PACK_BUFFER, 0);
  printf ("packed %d %d %d %d\n", one[0], one[1], one[2], one[3]);
  glBindVertexArray (0);
  glDeleteVertexArrays (1, &vao);
  errors ("es3");
}

/* Two contexts that share: each keeps its own state. */
static void contexts (void) {
  glClearColor (0, 0, 1, 1);
  glEnable (GL_SCISSOR_TEST);
  glScissor (0, 0, 16, 32);
  eglMakeCurrent (dpy, surface, surface, second);
  GLint box[4];
  GLfloat color[4];
  glGetIntegerv (GL_SCISSOR_BOX, box);
  glGetFloatv (GL_COLOR_CLEAR_VALUE, color);
  printf ("second %d %d %d %d, %.1f %.1f, scissor %d, program %d\n", box[0], box[1], box[2], box[3], color[0], color[2], glIsEnabled (GL_SCISSOR_TEST), glIsProgram (flat));
  glClearColor (0, 1, 0, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  eglMakeCurrent (dpy, surface, surface, ctx);
  glClear (GL_COLOR_BUFFER_BIT);
  picture ("contexts");
  glDisable (GL_SCISSOR_TEST);
  errors ("contexts");
}

static void mistakes (void) {
  glEnable (0x1234);
  GLenum first = glGetError (), next = glGetError ();
  printf ("enum %04x %04x\n", first, next);
  glBindBuffer (GL_ARRAY_BUFFER, 0);
  glBufferData (GL_ARRAY_BUFFER, 4, NULL, GL_STATIC_DRAW);
  printf ("no buffer %04x\n", glGetError ());
  glUseProgram (12345);
  printf ("no program %04x\n", glGetError ());
  GLint max = 0;
  glGetIntegerv (GL_MAX_TEXTURE_SIZE, &max);
  printf ("texture size %d\n", max >= 2048);
  printf ("extensions %d\n", strstr ((const char *) glGetString (GL_EXTENSIONS), "GL_OES_vertex_array_object") != NULL);
}

/* What a program's own calls determine of the state: the library answers these, and must answer as OpenGL ES does,
 * after calls that failed and after objects were deleted too. */
/* A block the shader declares and does not read, with no buffer behind it and then with one too small: both draw. */
static void unbacked (void) {
  const char *vs = "#version 300 es\nlayout(location=0) in vec2 pos; layout(std140) uniform Camera { mat4 view[4]; }; void main () { gl_Position = vec4 (pos * 0.6, 0.0, 1.0); }";
  const char *fs = "#version 300 es\nprecision mediump float; layout(std140) uniform Paint { vec4 paint; }; out vec4 o; void main () { o = vec4 (0.0, 1.0, 0.0, 1.0); }";
  GLuint p = program (vs, fs), b, small;
  glUniformBlockBinding (p, glGetUniformBlockIndex (p, "Camera"), 4);
  glUniformBlockBinding (p, glGetUniformBlockIndex (p, "Paint"), 5);
  glGenBuffers (1, &b), glGenBuffers (1, &small);
  glBindBuffer (GL_ARRAY_BUFFER, b);
  glBufferData (GL_ARRAY_BUFFER, sizeof quad, quad, GL_STATIC_DRAW);
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, 0);
  glEnableVertexAttribArray (0);
  glUseProgram (p);
  glClearColor (0, 0, 0, 1);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  picture ("unbacked");
  glBindBuffer (GL_UNIFORM_BUFFER, small);
  glBufferData (GL_UNIFORM_BUFFER, 4, NULL, GL_STATIC_DRAW);
  glBindBufferBase (GL_UNIFORM_BUFFER, 4, small);
  glClear (GL_COLOR_BUFFER_BIT);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  picture ("small-block");
  GLint bound = -1;
  glGetIntegeri_v (GL_UNIFORM_BUFFER_BINDING, 5, &bound);
  printf ("unbacked stays unbound %d\n", bound);
  glDisableVertexAttribArray (0);
  glBindBuffer (GL_UNIFORM_BUFFER, 0);
  errors ("unbacked");
}

/* The depth buffer that is attached is also read, with nothing writing it: once with no depth test, once with the test on
 * and the mask off. */
static void reading_depth (void) {
  const char *vs = "#version 300 es\nlayout(location=0) in vec2 pos; uniform float z; void main () { gl_Position = vec4 (pos * 0.8, z, 1.0); }";
  const char *fs = "#version 300 es\nprecision highp float; uniform highp sampler2D depth; out vec4 o; void main () { float d = texture (depth, gl_FragCoord.xy / 32.0).x; o = vec4 (d, d < 1.0 ? 1.0 : 0.0, 0.2, 1.0); }";
  GLuint p = program (vs, fs), b, color, depth, fbo;
  glGenBuffers (1, &b), glGenTextures (1, &color), glGenTextures (1, &depth), glGenFramebuffers (1, &fbo);
  glActiveTexture (GL_TEXTURE0);
  glBindTexture (GL_TEXTURE_2D, color);
  glTexStorage2D (GL_TEXTURE_2D, 1, GL_RGBA8, W, H);
  glBindTexture (GL_TEXTURE_2D, depth);
  glTexStorage2D (GL_TEXTURE_2D, 1, GL_DEPTH_COMPONENT24, W, H);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glBindFramebuffer (GL_FRAMEBUFFER, fbo);
  glFramebufferTexture2D (GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, color, 0);
  glFramebufferTexture2D (GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, depth, 0);
  glBindBuffer (GL_ARRAY_BUFFER, b);
  glBufferData (GL_ARRAY_BUFFER, sizeof quad, quad, GL_STATIC_DRAW);
  glVertexAttribPointer (0, 2, GL_FLOAT, GL_FALSE, 0, 0);
  glEnableVertexAttribArray (0);
  glUseProgram (p);
  glUniform1i (glGetUniformLocation (p, "depth"), 0);
  glClearDepthf (0.25f);
  glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glUniform1f (glGetUniformLocation (p, "z"), 0.0f);
  glDisable (GL_DEPTH_TEST);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  picture ("depth-read");
  glClearDepthf (0.75f);
  glClear (GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glEnable (GL_DEPTH_TEST), glDepthMask (GL_FALSE);
  glDrawArrays (GL_TRIANGLE_STRIP, 0, 4);
  picture ("depth-read-tested");
  glDisable (GL_DEPTH_TEST), glDepthMask (GL_TRUE), glClearDepthf (1.0f);
  glBindFramebuffer (GL_FRAMEBUFFER, 0);
  glDisableVertexAttribArray (0);
  glDeleteFramebuffers (1, &fbo);
  errors ("reading depth");
}

static void say (const char *name, GLenum pname, int n) {
  GLint v[4] = { 0 };
  glGetIntegerv (pname, v);
  printf ("%s", name);
  for (int i = 0; i < n; i++) printf (" %d", v[i]);
  printf ("\n");
}
static void kept (void) {
  static const GLenum pnames[] = { GL_CURRENT_PROGRAM, GL_ACTIVE_TEXTURE, GL_TEXTURE_BINDING_2D, GL_FRAMEBUFFER_BINDING, GL_RENDERBUFFER_BINDING,
    GL_BLEND_SRC_RGB, GL_BLEND_DST_ALPHA, GL_BLEND_EQUATION_RGB, GL_DEPTH_FUNC, GL_CULL_FACE_MODE, GL_FRONT_FACE, GL_DEPTH_WRITEMASK,
    GL_STENCIL_FUNC, GL_STENCIL_BACK_FAIL, GL_STENCIL_VALUE_MASK };
  GLuint p = program (vs_flat, fs_flat), tex[2], fbo, rb;
  glGenTextures (2, tex), glGenFramebuffers (1, &fbo), glGenRenderbuffers (1, &rb);
  glUseProgram (p);
  glActiveTexture (GL_TEXTURE3);
  glBindTexture (GL_TEXTURE_2D, tex[0]);
  glBindFramebuffer (GL_FRAMEBUFFER, fbo);
  glBindRenderbuffer (GL_RENDERBUFFER, rb);
  glBlendFunc (GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  glBlendEquation (GL_FUNC_SUBTRACT);
  glDepthFunc (GL_LEQUAL), glCullFace (GL_FRONT), glFrontFace (GL_CW), glDepthMask (GL_FALSE);
  glStencilFunc (GL_EQUAL, 5, 0xff), glStencilOpSeparate (GL_BACK, GL_ZERO, GL_KEEP, GL_INCR);
  /* Names are each implementation's own: what is compared is that they are the ones bound. */
  const GLuint mine[] = { p, 0, tex[0], fbo, rb };
  for (size_t i = 0; i < sizeof pnames / sizeof *pnames; i++) {
    GLint v = 0;
    glGetIntegerv (pnames[i], &v);
    if (i < 5 && i != 1) printf ("kept %d\n", (GLuint) v == mine[i]);
    else printf ("kept %d\n", v);
  }
  /* Calls that fail change nothing. */
  glDepthFunc (0x1234), glViewport (0, 0, -1, 4), glBindTexture (GL_TEXTURE_CUBE_MAP, tex[0]);
  while (glGetError ()) {}
  say ("still", GL_DEPTH_FUNC, 1), say ("cube", GL_TEXTURE_BINDING_CUBE_MAP, 1), say ("viewport", GL_VIEWPORT, 4);
  printf ("status %x %x\n", glCheckFramebufferStatus (GL_FRAMEBUFFER), glCheckFramebufferStatus (GL_FRAMEBUFFER));
  glBindRenderbuffer (GL_RENDERBUFFER, rb);
  glRenderbufferStorage (GL_RENDERBUFFER, GL_RGBA8, 4, 4);
  glFramebufferRenderbuffer (GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb);
  printf ("status %x\n", glCheckFramebufferStatus (GL_FRAMEBUFFER));
  glDeleteTextures (2, tex), glDeleteRenderbuffers (1, &rb), glDeleteFramebuffers (1, &fbo);
  say ("gone", GL_TEXTURE_BINDING_2D, 1), say ("gone", GL_RENDERBUFFER_BINDING, 1), say ("gone", GL_FRAMEBUFFER_BINDING, 1);
  printf ("enabled %d %d, uniform %d %d, attribute %d\n", glIsEnabled (GL_DITHER), glIsEnabled (GL_STENCIL_TEST),
    glGetUniformLocation (p, "none"), glGetUniformLocation (p, "none"), glGetAttribLocation (p, "pos"));
  glActiveTexture (GL_TEXTURE0), glUseProgram (0), glDepthFunc (GL_LESS), glCullFace (GL_BACK), glFrontFace (GL_CCW), glDepthMask (GL_TRUE);
  glBlendFunc (GL_ONE, GL_ZERO), glBlendEquation (GL_FUNC_ADD);
  errors ("kept");
}

int main (void) {
  init ();
  clears ();
  buffers ();
  client_arrays ();
  textures ();
  es3 ();
  contexts ();
  mistakes ();
  kept ();
  unbacked ();
  reading_depth ();
  glFinish ();
  printf ("done\n");
  return 0;
}
