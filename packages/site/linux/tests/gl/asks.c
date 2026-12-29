/* The frames of a running program ask the display nothing: every question here is answered by what the program's own
 * calls did. The harness counts the questions: as many after fifty frames as after one. */
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <stdio.h>
#include <stdlib.h>

/* What eglSwapBuffers of a window does, which this harness has none of. */
int orivon_egl_hand_over (void *surface, unsigned frame);

int main (int argc, char **argv) {
  int frames = argc > 1 ? atoi (argv[1]) : 1;
  EGLDisplay d = eglGetDisplay (EGL_DEFAULT_DISPLAY);
  EGLConfig config;
  EGLint n = 0, size[] = { EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE }, three[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
  eglInitialize (d, NULL, NULL);
  eglChooseConfig (d, (EGLint[]) { EGL_NONE }, &config, 1, &n);
  EGLSurface s = eglCreatePbufferSurface (d, config, size);
  eglMakeCurrent (d, s, s, eglCreateContext (d, config, EGL_NO_CONTEXT, three));
  const char *vs = "attribute vec2 pos; uniform float scale; void main () { gl_Position = vec4 (pos * scale, 0.0, 1.0); }";
  const char *fs = "precision mediump float; void main () { gl_FragColor = vec4 (1.0); }";
  GLuint p = glCreateProgram (), v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER), tex, fbo;
  glShaderSource (v, 1, &vs, NULL), glShaderSource (f, 1, &fs, NULL);
  glCompileShader (v), glCompileShader (f), glAttachShader (p, v), glAttachShader (p, f), glLinkProgram (p);
  GLint ok = 0;
  glGetProgramiv (p, GL_LINK_STATUS, &ok);
  glGenTextures (1, &tex), glGenFramebuffers (1, &fbo);
  glBindTexture (GL_TEXTURE_2D, tex);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 16, 16, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
  glBindFramebuffer (GL_FRAMEBUFFER, fbo);
  glFramebufferTexture2D (GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
  long sum = 0;
  for (int i = 0; i < frames; i++) {
    GLint a[4];
    GLfloat c[4];
    glBindFramebuffer (GL_FRAMEBUFFER, fbo);
    sum += glCheckFramebufferStatus (GL_FRAMEBUFFER);
    glUseProgram (p), glEnable (GL_BLEND), glViewport (0, 0, 16, 16), glActiveTexture (GL_TEXTURE1);
    sum += glGetUniformLocation (p, "scale") + glGetUniformLocation (p, "none") + glGetAttribLocation (p, "pos") + glIsEnabled (GL_BLEND);
    static const GLenum pnames[] = { GL_CURRENT_PROGRAM, GL_VIEWPORT, GL_ACTIVE_TEXTURE, GL_TEXTURE_BINDING_2D, GL_ARRAY_BUFFER_BINDING,
      GL_FRAMEBUFFER_BINDING, GL_BLEND_SRC_RGB, GL_DEPTH_FUNC, GL_COLOR_WRITEMASK, GL_BLEND };
    for (size_t k = 0; k < sizeof pnames / sizeof *pnames; k++) glGetIntegerv (pnames[k], a), sum += a[0];
    glGetFloatv (GL_COLOR_CLEAR_VALUE, c);
    glBindFramebuffer (GL_FRAMEBUFFER, 0);
    glClear (GL_COLOR_BUFFER_BIT);
    GLsync sync = glFenceSync (GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
    sum += glClientWaitSync (sync, GL_SYNC_FLUSH_COMMANDS_BIT, 1000000000ull) == GL_ALREADY_SIGNALED;
    glDeleteSync (sync);
    GLuint stream = 77;
    glBindBuffer (GL_ARRAY_BUFFER, stream);
    glBufferData (GL_ARRAY_BUFFER, 64 + i * 4, NULL, GL_STREAM_DRAW);
    glClearBufferfi (GL_DEPTH_STENCIL, 0, 1.0f, 0);
    glDrawArrays (GL_TRIANGLES, 0, 3);
    sum += 1 + glGetError ();
    orivon_egl_hand_over (s, (unsigned) i + 1);
  }
  /* A draw that fails in a running frame is told after the swap. */
  glDrawArrays (0x1234, 0, 3);
  orivon_egl_hand_over (s, (unsigned) frames + 1);
  printf ("late %04x\n", glGetError ());
  glFinish ();
  printf ("frames %d, %s\n", frames, sum && ok ? "answered" : "wrong");
  return 0;
}
