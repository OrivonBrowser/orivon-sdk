/* 3D textures: every slice sampled, by the fixed pipeline and by a shader, filled whole, in parts, with the unpack
 * settings, from the frame, through mipmaps and drawn into. */
#include "probe.h"
#include "reset.h"

static GLubyte px[4 * 4 * 4 * 4];

static void colours (void) {
  for (int i = 0; i < 64; i++) px[i * 4] = (GLubyte) (i * 4), px[i * 4 + 1] = (GLubyte) (255 - i * 3), px[i * 4 + 2] = (GLubyte) (i & 1 ? 255 : 0), px[i * 4 + 3] = (GLubyte) (255 - i);
}

static GLuint volume (GLenum filter) {
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_3D, t);
  glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MIN_FILTER, filter), glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MAG_FILTER, filter);
  glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE), glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  return t;
}

static void slices (const char *name) {
  static const float s[] = { 0, 1, 1, 0 }, u[] = { 0, 0, 1, 1 };
  for (int z = 0; z < 4; z++) {
    char tag[32];
    begin_frame (), glBegin (GL_QUADS);
    for (int c = 0; c < 4; c++) glTexCoord3f (s[c], u[c], (z + 0.5f) / 4), glVertex2f (s[c] * 2 - 1, u[c] * 2 - 1);
    glEnd ();
    snprintf (tag, sizeof tag, "%s%d", name, z), picture (tag);
  }
}

static void whole (void) {
  colours (), volume (GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glEnable (GL_TEXTURE_3D), slices ("z");
  glTexSubImage3D (GL_TEXTURE_3D, 0, 1, 1, 2, 2, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, px), slices ("sub");
}

static void between (void) {
  colours (), volume (GL_LINEAR);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGB, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glEnable (GL_TEXTURE_3D);
  begin_frame (), glBegin (GL_QUADS);
  glTexCoord3f (0, 0, 0), glVertex2f (-1, -1), glTexCoord3f (1, 0, 0), glVertex2f (1, -1), glTexCoord3f (1, 1, 1), glVertex2f (1, 1), glTexCoord3f (0, 1, 1), glVertex2f (-1, 1);
  glEnd (), picture ("linear");
}

static void formats (void) {
  GLubyte lum[4 * 4 * 4];
  GLushort packed[4 * 4 * 4];
  for (int i = 0; i < 64; i++) lum[i] = (GLubyte) (i * 4), packed[i] = (GLushort) (i * 1031);
  volume (GL_NEAREST), glEnable (GL_TEXTURE_3D);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_LUMINANCE, 4, 4, 4, 0, GL_LUMINANCE, GL_UNSIGNED_BYTE, lum), slices ("lum");
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGB, 4, 4, 4, 0, GL_RGB, GL_UNSIGNED_SHORT_5_6_5, packed), slices ("565");
  glTexImage3D (GL_TEXTURE_3D, 0, GL_INTENSITY, 4, 4, 4, 0, GL_LUMINANCE, GL_UNSIGNED_BYTE, lum), slices ("intensity");
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_BGRA, GL_UNSIGNED_BYTE, px), slices ("bgra");
}

static void unpack (void) {
  static GLubyte big[7 * 6 * 6 * 4];
  for (int i = 0; i < (int) sizeof big; i++) big[i] = (GLubyte) (i * 7);
  volume (GL_NEAREST), glEnable (GL_TEXTURE_3D);
  glPixelStorei (GL_UNPACK_ROW_LENGTH, 7), glPixelStorei (GL_UNPACK_IMAGE_HEIGHT, 6), glPixelStorei (GL_UNPACK_SKIP_PIXELS, 1);
  glPixelStorei (GL_UNPACK_SKIP_ROWS, 1), glPixelStorei (GL_UNPACK_SKIP_IMAGES, 1);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, big);
  GLint v[2];
  glGetIntegerv (GL_UNPACK_SKIP_IMAGES, v), glGetIntegerv (GL_UNPACK_IMAGE_HEIGHT, v + 1), ints ("unpack", v, 2);
  glPixelStorei (GL_UNPACK_ROW_LENGTH, 0), glPixelStorei (GL_UNPACK_IMAGE_HEIGHT, 0), glPixelStorei (GL_UNPACK_SKIP_PIXELS, 0);
  glPixelStorei (GL_UNPACK_SKIP_ROWS, 0), glPixelStorei (GL_UNPACK_SKIP_IMAGES, 0);
  slices ("unpacked");
  GLint got = 0;
  glGetIntegerv (GL_TEXTURE_BINDING_3D, &got), VAL ("bound %d", got != 0);
}

static void from_frame (void) {
  colours (), volume (GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  begin_frame (), glColor3f (0, 1, 1), glRectf (-1, -1, 0, 1), glColor3f (1, 1, 1);
  glCopyTexSubImage3D (GL_TEXTURE_3D, 0, 0, 0, 1, 14, 14, 4, 4);
  glEnable (GL_TEXTURE_3D), slices ("copied");
}

static void mipmapped (void) {
  static GLubyte level[4 * 4 * 4 * 4];
  static const GLubyte tint[3][4] = { { 255, 0, 0, 255 }, { 0, 255, 0, 255 }, { 0, 0, 255, 255 } };
  volume (GL_NEAREST), glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MIN_FILTER, GL_NEAREST_MIPMAP_NEAREST);
  for (int l = 0; l < 3; l++) {
    for (int i = 0; i < 64; i++) memcpy (level + i * 4, tint[l], 4);
    glTexImage3D (GL_TEXTURE_3D, l, GL_RGBA, 4 >> l, 4 >> l, 4 >> l, 0, GL_RGBA, GL_UNSIGNED_BYTE, level);
  }
  glEnable (GL_TEXTURE_3D);
  for (int times = 4; times <= 32; times *= 2) {
    char tag[16];
    begin_frame (), glBegin (GL_QUADS);
    glTexCoord3f (0, 0, 0.5f), glVertex2f (-1, -1), glTexCoord3f (times, 0, 0.5f), glVertex2f (1, -1);
    glTexCoord3f (times, times, 0.5f), glVertex2f (1, 1), glTexCoord3f (0, times, 0.5f), glVertex2f (-1, 1);
    glEnd ();
    snprintf (tag, sizeof tag, "times%d", times), picture (tag);
  }
}

static void read_back (void) {
  static GLubyte got[4 * 4 * 4 * 4];
  colours (), volume (GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glGetTexImage (GL_TEXTURE_3D, 0, GL_RGBA, GL_UNSIGNED_BYTE, got);
  VAL ("same %d", !memcmp (got, px, sizeof px));
}

static void compressed_images (void) {
  static const GLubyte dxt[32] = { 200, 40, 0x88, 0x46, 0x22, 0x91, 0x10, 0x7c, 0x00, 0xf8, 0xe0, 0x07, 0x50, 0xfa, 0x05, 0xaf,
    255, 10, 0x10, 0x32, 0x54, 0x76, 0x98, 0xba, 0x1f, 0x00, 0x00, 0xf8, 0x05, 0xaf, 0x50, 0xfa };
  volume (GL_NEAREST), glEnable (GL_TEXTURE_3D);
  glCompressedTexImage3D (GL_TEXTURE_3D, 0, 0x83F3, 4, 4, 2, 0, 32, dxt), errors ("image"), slices ("dxt");
  glCompressedTexSubImage3D (GL_TEXTURE_3D, 0, 0, 0, 1, 4, 4, 1, 0x83F3, 16, dxt), errors ("sub"), slices ("dxtsub");
}

static void shader (void) {
  static const char *src = "uniform sampler3D s; uniform float z; void main () { gl_FragColor = texture3D (s, vec3 (gl_TexCoord[0].st, z)); }";
  colours (), volume (GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  GLuint f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram ();
  glShaderSource (f, 1, &src, NULL), glCompileShader (f), glAttachShader (p, f), glLinkProgram (p), glUseProgram (p);
  GLint linked = 0;
  glGetProgramiv (p, GL_LINK_STATUS, &linked), VAL ("linked %d", linked);
  glUniform1i (glGetUniformLocation (p, "s"), 0);
  for (int z = 0; z < 4; z++) {
    char tag[16];
    glUniform1f (glGetUniformLocation (p, "z"), (z + 0.5f) / 4);
    begin_frame (), quad (-1, -1, 1, 1);
    snprintf (tag, sizeof tag, "glsl%d", z), picture (tag);
  }
  glUseProgram (0), glDeleteProgram (p), glDeleteShader (f);
}

static void both_on_a_unit (void) {
  colours (), volume (GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  checker ();
  glEnable (GL_TEXTURE_2D), glEnable (GL_TEXTURE_3D), slices ("over2d");
  glDisable (GL_TEXTURE_3D), begin_frame (), quad (-1, -1, 1, 1), picture ("under2d");
}

static void drawn_into (void) {
  GLuint t = volume (GL_NEAREST), fb;
  colours ();
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glGenFramebuffers (1, &fb), glBindFramebuffer (GL_FRAMEBUFFER, fb);
  glFramebufferTexture3D (GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_3D, t, 0, 2);
  VAL ("status %04x", glCheckFramebufferStatus (GL_FRAMEBUFFER));
  glViewport (0, 0, 4, 4), glClearColor (1, 0, 1, 1), glClear (GL_COLOR_BUFFER_BIT);
  glFramebufferTextureLayer (GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, t, 0, 3);
  glClearColor (1, 1, 0, 1), glClear (GL_COLOR_BUFFER_BIT);
  glBindFramebuffer (GL_FRAMEBUFFER, 0), glDeleteFramebuffers (1, &fb);
  glEnable (GL_TEXTURE_3D), slices ("drawn");
}

static void unnamed_and_deleted (void) {
  colours ();
  glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glEnable (GL_TEXTURE_3D), slices ("zero");
  GLuint t = volume (GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glDeleteTextures (1, &t);
  slices ("after");
  glTexImage3D (GL_PROXY_TEXTURE_3D, 0, GL_RGBA, 8, 8, 8, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
  errors ("proxy");
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "whole", whole }, { "between", between }, { "formats", formats }, { "unpack", unpack },
    { "fromframe", from_frame }, { "mipmapped", mipmapped }, { "readback", read_back }, { "compressed", compressed_images }, { "shader", shader }, { "bothonaunit", both_on_a_unit }, { "drawninto", drawn_into }, { "unnamed", unnamed_and_deleted } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
