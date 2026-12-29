#include "probe.h"
#include "reset.h"

static void draw (const char *tag) { begin_frame (), glColor4f (1, 1, 1, 1), quad (-1, -1, 1, 1), picture (tag); }

static GLuint tex (GLint internal, GLenum format, GLenum type, const void *data, int w, int h) {
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage2D (GL_TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  return t;
}

static void formats (void) {
  static const struct { const char *name; GLint internal; GLenum format, type; } f[] = {
    { "rgba", GL_RGBA, GL_RGBA, GL_UNSIGNED_BYTE }, { "rgb", GL_RGB, GL_RGB, GL_UNSIGNED_BYTE }, { "alpha", GL_ALPHA, GL_ALPHA, GL_UNSIGNED_BYTE },
    { "lum", GL_LUMINANCE, GL_LUMINANCE, GL_UNSIGNED_BYTE }, { "lumalpha", GL_LUMINANCE_ALPHA, GL_LUMINANCE_ALPHA, GL_UNSIGNED_BYTE },
    { "intensity", GL_INTENSITY, GL_LUMINANCE, GL_UNSIGNED_BYTE }, { "red", GL_RGB, GL_RED, GL_UNSIGNED_BYTE }, { "green", GL_RGB, GL_GREEN, GL_UNSIGNED_BYTE },
    { "blue", GL_RGB, GL_BLUE, GL_UNSIGNED_BYTE }, { "bgr", GL_RGB, GL_BGR, GL_UNSIGNED_BYTE }, { "bgra", GL_RGBA8, GL_BGRA, GL_UNSIGNED_BYTE },
    { "565", GL_RGB, GL_RGB, GL_UNSIGNED_SHORT_5_6_5 }, { "4444", GL_RGBA, GL_RGBA, GL_UNSIGNED_SHORT_4_4_4_4 }, { "5551", GL_RGBA, GL_RGBA, GL_UNSIGNED_SHORT_5_5_5_1 },
    { "1555rev", GL_RGBA, GL_BGRA, GL_UNSIGNED_SHORT_1_5_5_5_REV }, { "8888", GL_RGBA, GL_RGBA, GL_UNSIGNED_INT_8_8_8_8 }, { "8888rev", GL_RGBA, GL_BGRA, GL_UNSIGNED_INT_8_8_8_8_REV },
    { "332", GL_RGB, GL_RGB, GL_UNSIGNED_BYTE_3_3_2 }, { "233rev", GL_RGB, GL_RGB, GL_UNSIGNED_BYTE_2_3_3_REV }, { "rgb10a2", GL_RGB10_A2, GL_RGBA, GL_UNSIGNED_INT_2_10_10_10_REV },
    { "float", GL_RGBA, GL_RGBA, GL_FLOAT }, { "ushort", GL_RGBA16, GL_RGBA, GL_UNSIGNED_SHORT }, { "srgb", GL_SRGB8_ALPHA8, GL_RGBA, GL_UNSIGNED_BYTE },
    { "sized_alpha8", GL_ALPHA8, GL_ALPHA, GL_UNSIGNED_BYTE }, { "sized_l8a8", GL_LUMINANCE8_ALPHA8, GL_LUMINANCE_ALPHA, GL_UNSIGNED_BYTE }, { "three", 3, GL_RGB, GL_UNSIGNED_BYTE }, { "four", 4, GL_RGBA, GL_UNSIGNED_BYTE }, { "one", 1, GL_LUMINANCE, GL_UNSIGNED_BYTE } };
  static unsigned char data[16 * 16];
  glEnable (GL_TEXTURE_2D), glEnable (GL_BLEND), glBlendFunc (GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  for (unsigned i = 0; i < sizeof f / sizeof *f; i++) {
    for (int b = 0; b < 16 * 16; b++) data[b] = (unsigned char) (b * 37 + 11);
    if (f[i].type == GL_FLOAT) for (int k = 0; k < 16; k++) ((float *) data)[k] = (float) k / 15;
    GLuint t = tex (f[i].internal, f[i].format, f[i].type, data, 2, 2);
    draw (f[i].name);
    errors (f[i].name);
    glDeleteTextures (1, &t);
  }
}

static void env_modes (void) {
  static const GLint modes[] = { GL_MODULATE, GL_REPLACE, GL_DECAL, GL_BLEND, GL_ADD, GL_COMBINE };
  static const char *names[] = { "modulate", "replace", "decal", "blend", "add", "combine_default" };
  const GLfloat env[] = { 0.2f, 0.8f, 0.4f, 0.5f };
  checker (), glEnable (GL_TEXTURE_2D), glTexEnvfv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_COLOR, env);
  for (int m = 0; m < 6; m++) begin_frame (), glTexEnvi (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, modes[m]), glColor4f (0.6f, 0.5f, 0.9f, 0.7f), quad (-1, -1, 1, 1), picture (names[m]);
}

static void combine (void) {
  static const GLint rgb[] = { GL_REPLACE, GL_MODULATE, GL_ADD, GL_ADD_SIGNED, GL_INTERPOLATE, GL_SUBTRACT, GL_DOT3_RGB, GL_DOT3_RGBA };
  char tag[16];
  const GLfloat env[] = { 0.3f, 0.6f, 0.9f, 0.4f };
  checker (), glEnable (GL_TEXTURE_2D), glTexEnvfv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_COLOR, env), glTexEnvi (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_COMBINE);
  glTexEnvi (GL_TEXTURE_ENV, GL_SRC0_RGB, GL_TEXTURE), glTexEnvi (GL_TEXTURE_ENV, GL_SRC1_RGB, GL_PRIMARY_COLOR), glTexEnvi (GL_TEXTURE_ENV, GL_SRC2_RGB, GL_CONSTANT);
  for (int m = 0; m < 8; m++) {
    begin_frame (), glTexEnvi (GL_TEXTURE_ENV, GL_COMBINE_RGB, rgb[m]), glColor4f (0.7f, 0.5f, 0.8f, 0.6f), quad (-1, -1, 1, 1);
    snprintf (tag, sizeof tag, "rgb%d", m), picture (tag);
  }
  glTexEnvi (GL_TEXTURE_ENV, GL_COMBINE_RGB, GL_MODULATE);
  glTexEnvi (GL_TEXTURE_ENV, GL_OPERAND0_RGB, GL_ONE_MINUS_SRC_COLOR), glTexEnvi (GL_TEXTURE_ENV, GL_OPERAND1_RGB, GL_SRC_ALPHA), draw ("operands");
  glTexEnvi (GL_TEXTURE_ENV, GL_OPERAND0_RGB, GL_SRC_COLOR), glTexEnvi (GL_TEXTURE_ENV, GL_OPERAND1_RGB, GL_SRC_COLOR);
  glTexEnvf (GL_TEXTURE_ENV, GL_RGB_SCALE, 2), draw ("scale"), glTexEnvf (GL_TEXTURE_ENV, GL_RGB_SCALE, 1);
  glEnable (GL_BLEND), glBlendFunc (GL_SRC_ALPHA, GL_ZERO);
  glTexEnvi (GL_TEXTURE_ENV, GL_COMBINE_ALPHA, GL_INTERPOLATE), glTexEnvi (GL_TEXTURE_ENV, GL_SRC0_ALPHA, GL_TEXTURE), glTexEnvi (GL_TEXTURE_ENV, GL_SRC1_ALPHA, GL_PRIMARY_COLOR), glTexEnvi (GL_TEXTURE_ENV, GL_SRC2_ALPHA, GL_CONSTANT), draw ("alpha_interpolate");
  glTexEnvi (GL_TEXTURE_ENV, GL_COMBINE_ALPHA, GL_MODULATE);
}

static void multitex (void) {
  GLuint a = checker ();
  static const GLubyte px[] = { 255, 128, 0, 255, 0, 255, 128, 255, 128, 0, 255, 255, 255, 255, 255, 255 };
  glEnable (GL_TEXTURE_2D);
  glActiveTexture (GL_TEXTURE1);
  tex (GL_RGBA, GL_RGBA, GL_UNSIGNED_BYTE, px, 2, 2);
  glEnable (GL_TEXTURE_2D), glTexEnvi (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE);
  glActiveTexture (GL_TEXTURE0), glBindTexture (GL_TEXTURE_2D, a);
  GLint units; glGetIntegerv (GL_MAX_TEXTURE_UNITS, &units); VAL ("units>=2 %d", units >= 2);
  begin_frame (), glBegin (GL_QUADS);
  static const float c[][2] = { { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 1 } };
  for (int i = 0; i < 4; i++) glMultiTexCoord2fv (GL_TEXTURE0, c[i]), glMultiTexCoord2f (GL_TEXTURE1, c[i][1], c[i][0]), glVertex2f (c[i][0] * 2 - 1, c[i][1] * 2 - 1);
  glEnd (), picture ("two_units");
}

static void texgen (void) {
  static const char *names[] = { "objectlinear", "eyelinear", "spheremap", "reflection", "normalmap" };
  static const GLint modes[] = { GL_OBJECT_LINEAR, GL_EYE_LINEAR, GL_SPHERE_MAP, GL_REFLECTION_MAP, GL_NORMAL_MAP };
  const GLfloat s[] = { 0.5f, 0, 0, 0.5f }, t[] = { 0, 0.5f, 0, 0.5f };
  checker (), glEnable (GL_TEXTURE_2D), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
  glEnable (GL_TEXTURE_GEN_S), glEnable (GL_TEXTURE_GEN_T);
  glTexGenfv (GL_S, GL_OBJECT_PLANE, s), glTexGenfv (GL_T, GL_OBJECT_PLANE, t), glTexGenfv (GL_S, GL_EYE_PLANE, s), glTexGenfv (GL_T, GL_EYE_PLANE, t);
  for (int m = 0; m < 5; m++) {
    glTexGeni (GL_S, GL_TEXTURE_GEN_MODE, modes[m]), glTexGeni (GL_T, GL_TEXTURE_GEN_MODE, modes[m]);
    begin_frame (), glNormal3f (0.3f, 0.4f, 0.86f), glBegin (GL_QUADS), glVertex3f (-1, -1, 0), glVertex3f (1, -1, 0), glVertex3f (1, 1, 0), glVertex3f (-1, 1, 0), glEnd ();
    picture (names[m]);
  }
  GLint v; glGetTexGeniv (GL_S, GL_TEXTURE_GEN_MODE, &v), VAL ("mode %x", v);
  GLfloat p[4]; glGetTexGenfv (GL_T, GL_OBJECT_PLANE, p), floats ("plane", p, 4);
  const GLdouble dp[] = { 1, 0, 0, 0 };
  glTexGendv (GL_S, GL_OBJECT_PLANE, dp), glTexGend (GL_S, GL_TEXTURE_GEN_MODE, GL_OBJECT_LINEAR);
  GLdouble d[4]; glGetTexGendv (GL_S, GL_OBJECT_PLANE, d), VAL ("dplane %.2f %.2f", d[0], d[1]);
}

static void wrap_filter (void) {
  static const GLint w[] = { GL_REPEAT, GL_CLAMP, GL_CLAMP_TO_EDGE, GL_CLAMP_TO_BORDER, GL_MIRRORED_REPEAT };
  static const char *names[] = { "repeat", "clamp", "edge", "border", "mirror" };
  const GLfloat border[] = { 1, 0, 1, 1 };
  checker (), glEnable (GL_TEXTURE_2D), glTexParameterfv (GL_TEXTURE_2D, GL_TEXTURE_BORDER_COLOR, border);
  for (int m = 0; m < 5; m++) {
    begin_frame (), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, w[m]), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, w[m]);
    glBegin (GL_QUADS), glTexCoord2f (-1, -1), glVertex2f (-1, -1), glTexCoord2f (2, -1), glVertex2f (1, -1), glTexCoord2f (2, 2), glVertex2f (1, 1), glTexCoord2f (-1, 2), glVertex2f (-1, 1), glEnd ();
    picture (names[m]);
  }
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE), draw ("linear");
  GLint v; glGetTexParameteriv (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, &v), VAL ("wrap %x", v);
  GLfloat f[4]; glGetTexParameterfv (GL_TEXTURE_2D, GL_TEXTURE_BORDER_COLOR, f), floats ("border", f, 4);
}

static void mipmaps (void) {
  GLubyte px[16 * 16 * 4];
  for (int i = 0; i < 16 * 16; i++) px[i * 4] = (i / 16 + i) & 1 ? 255 : 0, px[i * 4 + 1] = (GLubyte) (i), px[i * 4 + 2] = 50, px[i * 4 + 3] = 255;
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t), glEnable (GL_TEXTURE_2D);
  glTexParameteri (GL_TEXTURE_2D, GL_GENERATE_MIPMAP, GL_TRUE);
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST_MIPMAP_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 16, 16, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  begin_frame (), quad (-0.25f, -0.25f, 0.25f, 0.25f), picture ("generated");
  GLint w = 0; glGetTexLevelParameteriv (GL_TEXTURE_2D, 2, GL_TEXTURE_WIDTH, &w); VAL ("level2 %d", w);
  GLubyte red[8 * 8 * 4];
  for (int i = 0; i < 64; i++) red[i * 4] = 255, red[i * 4 + 1] = 0, red[i * 4 + 2] = 0, red[i * 4 + 3] = 255;
  glTexParameteri (GL_TEXTURE_2D, GL_GENERATE_MIPMAP, GL_FALSE);
  glTexImage2D (GL_TEXTURE_2D, 1, GL_RGBA, 8, 8, 0, GL_RGBA, GL_UNSIGNED_BYTE, red);
  begin_frame (), quad (-0.25f, -0.25f, 0.25f, 0.25f), picture ("own_level1");
  glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_BASE_LEVEL, 1), draw ("base_level"), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_BASE_LEVEL, 0);
  glTexEnvf (GL_TEXTURE_FILTER_CONTROL, GL_TEXTURE_LOD_BIAS, 3), begin_frame (), quad (-0.5f, -0.5f, 0.5f, 0.5f), picture ("lod_bias"), glTexEnvf (GL_TEXTURE_FILTER_CONTROL, GL_TEXTURE_LOD_BIAS, 0);
}

static void sub_copy (void) {
  GLubyte px[4 * 4 * 4];
  memset (px, 200, sizeof px);
  checker (), glEnable (GL_TEXTURE_2D);
  glTexSubImage2D (GL_TEXTURE_2D, 0, 1, 1, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, px), draw ("subimage");
  GLubyte back[64];
  glGetTexImage (GL_TEXTURE_2D, 0, GL_RGBA, GL_UNSIGNED_BYTE, back);
  int sum = 0; for (int i = 0; i < 64; i++) sum = sum * 31 + back[i];
  VAL ("getteximage %d %d %d %d %d", back[0], back[1], back[20], back[21], sum);
  glDisable (GL_TEXTURE_2D), begin_frame (), glColor3f (0.3f, 0.7f, 0.1f), quad (-1, -1, 0, 0), glColor3f (1, 1, 1), glEnable (GL_TEXTURE_2D);
  glCopyTexSubImage2D (GL_TEXTURE_2D, 0, 0, 0, 12, 12, 4, 4), draw ("copysub");
  glCopyTexImage2D (GL_TEXTURE_2D, 0, GL_RGB, 0, 0, 32, 32, 0), draw ("copyimage");
}

static void pixelstore (void) {
  GLubyte px[8 * 8 * 4];
  for (int i = 0; i < 64; i++) px[i * 4] = (GLubyte) (i * 4), px[i * 4 + 1] = (GLubyte) (i % 8 * 36), px[i * 4 + 2] = 0, px[i * 4 + 3] = 255;
  glPixelStorei (GL_UNPACK_ROW_LENGTH, 8), glPixelStorei (GL_UNPACK_SKIP_PIXELS, 2), glPixelStorei (GL_UNPACK_SKIP_ROWS, 3);
  glEnable (GL_TEXTURE_2D);
  tex (GL_RGBA, GL_RGBA, GL_UNSIGNED_BYTE, px, 4, 4), draw ("rowlength");
  glPixelStorei (GL_UNPACK_ROW_LENGTH, 0), glPixelStorei (GL_UNPACK_SKIP_PIXELS, 0), glPixelStorei (GL_UNPACK_SKIP_ROWS, 0);
  glPixelStorei (GL_UNPACK_SWAP_BYTES, 1);
  GLushort us[4] = { 0x00f8, 0xe007, 0x1f00, 0xffff };
  tex (GL_RGB, GL_RGB, GL_UNSIGNED_SHORT_5_6_5, us, 2, 2), draw ("swapbytes"), glPixelStorei (GL_UNPACK_SWAP_BYTES, 0);
  glPixelStorei (GL_UNPACK_ALIGNMENT, 1);
  tex (GL_RGB, GL_RGB, GL_UNSIGNED_BYTE, px, 3, 3), draw ("alignment1");
}

static void other_targets (void) {
  GLubyte px[4 * 4 * 4 * 4];
  for (int i = 0; i < 64; i++) px[i * 4] = (GLubyte) (i * 4), px[i * 4 + 1] = (GLubyte) (255 - i * 3), px[i * 4 + 2] = (GLubyte) (i & 1 ? 255 : 0), px[i * 4 + 3] = 255;
  GLuint t[3];
  glGenTextures (3, t);
  glBindTexture (GL_TEXTURE_1D, t[0]), glTexParameteri (GL_TEXTURE_1D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_1D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage1D (GL_TEXTURE_1D, 0, GL_RGBA, 8, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glTexSubImage1D (GL_TEXTURE_1D, 0, 1, 2, GL_RGBA, GL_UNSIGNED_BYTE, px + 128);
  glEnable (GL_TEXTURE_1D), draw ("tex1d");
  glColor3f (1, 1, 1), glCopyTexSubImage1D (GL_TEXTURE_1D, 0, 0, 0, 0, 4), draw ("copy1d");
  glCopyTexImage1D (GL_TEXTURE_1D, 0, GL_RGB, 0, 0, 8, 0), draw ("copyimage1d");
  glDisable (GL_TEXTURE_1D);
  glBindTexture (GL_TEXTURE_3D, t[1]), glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_3D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexImage3D (GL_TEXTURE_3D, 0, GL_RGBA, 4, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glTexSubImage3D (GL_TEXTURE_3D, 0, 0, 0, 2, 2, 2, 1, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glEnable (GL_TEXTURE_3D);
  for (int z = 0; z < 4; z++) {
    char tag[8];
    begin_frame (), glBegin (GL_QUADS);
    float r = (z + 0.5f) / 4;
    glTexCoord3f (0, 0, r), glVertex2f (-1, -1), glTexCoord3f (1, 0, r), glVertex2f (1, -1), glTexCoord3f (1, 1, r), glVertex2f (1, 1), glTexCoord3f (0, 1, r), glVertex2f (-1, 1), glEnd ();
    snprintf (tag, sizeof tag, "z%d", z), picture (tag);
  }
  glCopyTexSubImage3D (GL_TEXTURE_3D, 0, 0, 0, 0, 0, 0, 4, 4);
  glDisable (GL_TEXTURE_3D);
  glBindTexture (GL_TEXTURE_CUBE_MAP, t[2]), glTexParameteri (GL_TEXTURE_CUBE_MAP, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_CUBE_MAP, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  for (int f = 0; f < 6; f++) glTexImage2D (GL_TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, GL_RGBA, 4, 4, 0, GL_RGBA, GL_UNSIGNED_BYTE, px + f * 16);
  glEnable (GL_TEXTURE_CUBE_MAP);
  begin_frame ();
  static const float d[6][3] = { { 1, 0.1f, 0.2f }, { -1, 0.1f, 0.2f }, { 0.1f, 1, 0.2f }, { 0.1f, -1, 0.2f }, { 0.2f, 0.1f, 1 }, { 0.2f, 0.1f, -1 } };
  for (int f = 0; f < 6; f++) {
    float x = -1 + f * 0.33f;
    glTexCoord3fv (d[f]), glRectf (x, -0.5f, x + 0.3f, 0.5f);
  }
  picture ("cube");
}

static void compressed (void) {
  static const GLubyte dxt1[8] = { 0x00, 0xf8, 0xe0, 0x07, 0x50, 0xfa, 0x05, 0xaf };
  static const GLubyte dxt5[16] = { 200, 40, 0x88, 0x46, 0x22, 0x91, 0x10, 0x7c, 0x00, 0xf8, 0xe0, 0x07, 0x50, 0xfa, 0x05, 0xaf };
  glEnable (GL_TEXTURE_2D), glEnable (GL_BLEND), glBlendFunc (GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_2D, t), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glCompressedTexImage2D (GL_TEXTURE_2D, 0, 0x83F1, 4, 4, 0, 8, dxt1), draw ("dxt1");
  glCompressedTexSubImage2D (GL_TEXTURE_2D, 0, 0, 0, 4, 4, 0x83F1, 8, dxt1);
  glCompressedTexImage2D (GL_TEXTURE_2D, 0, 0x83F2, 4, 4, 0, 16, dxt5), draw ("dxt3");
  glCompressedTexImage2D (GL_TEXTURE_2D, 0, 0x83F3, 4, 4, 0, 16, dxt5), draw ("dxt5");
  GLint v; glGetIntegerv (GL_NUM_COMPRESSED_TEXTURE_FORMATS, &v), VAL ("formats>0 %d", v > 0);
}

static void objects (void) {
  GLuint t[2];
  GLboolean res[2];
  glGenTextures (2, t), VAL ("is_before %d", glIsTexture (t[0]));
  glBindTexture (GL_TEXTURE_2D, t[0]), VAL ("is %d", glIsTexture (t[0]));
  GLfloat prio[] = { 0.5f, 1 };
  glPrioritizeTextures (2, t, prio);
  GLboolean r = glAreTexturesResident (1, t, res); VAL ("resident %d", r);
  GLint v; glGetIntegerv (GL_TEXTURE_BINDING_2D, &v), VAL ("bound %d", v == (GLint) t[0]);
  glDeleteTextures (2, t), VAL ("is_after %d", glIsTexture (t[0]));
  GLint w; glGetIntegerv (GL_MAX_TEXTURE_SIZE, &w), VAL ("maxsize>=2048 %d", w >= 2048);
  glTexImage2D (GL_PROXY_TEXTURE_2D, 0, GL_RGBA, 64, 64, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL), glGetTexLevelParameteriv (GL_PROXY_TEXTURE_2D, 0, GL_TEXTURE_WIDTH, &w), VAL ("proxy %d", w);
  glTexImage2D (GL_PROXY_TEXTURE_2D, 0, GL_RGBA, 1 << 20, 64, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL), glGetTexLevelParameteriv (GL_PROXY_TEXTURE_2D, 0, GL_TEXTURE_WIDTH, &w), VAL ("proxy_too_big %d", w);
  errors ("proxy");
}

static void draw_wide (const char *tag) {
  begin_frame ();
  glBegin (GL_QUADS), glTexCoord2f (-1, -1), glVertex2f (-1, -1), glTexCoord2f (2, -1), glVertex2f (1, -1), glTexCoord2f (2, 2), glVertex2f (1, 1), glTexCoord2f (-1, 2), glVertex2f (-1, 1), glEnd ();
  picture (tag);
}

static void set_wrap (GLint w) { glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, w), glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, w); }

/* A parameter set before the first draw, then changed after it. */
static void before_and_after (void) {
  checker (), glEnable (GL_TEXTURE_2D);
  set_wrap (GL_CLAMP_TO_EDGE), draw_wide ("edge_first");
  set_wrap (GL_REPEAT), draw_wide ("then_repeat");
  set_wrap (GL_CLAMP_TO_EDGE), draw_wide ("edge_again");
}

/* As the red book does it: the texture object 0, internal format 3, set before the window is shaped. */
static void texture_zero (void) {
  static GLubyte image[16 * 16 * 3];
  for (int i = 0; i < 256; i++) image[i * 3] = image[i * 3 + 1] = image[i * 3 + 2] = (((i / 16) & 4) == 0) ^ ((i & 4) == 0) ? 255 : 0;
  glPixelStorei (GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D (GL_TEXTURE_2D, 0, 3, 16, 16, 0, GL_RGB, GL_UNSIGNED_BYTE, image);
  glTexParameterf (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE), glTexParameterf (GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glEnable (GL_TEXTURE_2D);
  glTexParameterf (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST), glTexParameterf (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  quad (-1, -1, 1, 1), picture ("nearest");
  begin_frame (), glTexParameterf (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR), glTexParameterf (GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  quad (-1, -1, 1, 1), picture ("linear");
  begin_frame (), glTexEnvf (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_DECAL), quad (-1, -1, 1, 1), picture ("decal");
  glTexImage2D (GL_TEXTURE_2D, 0, 3, 16, 16, 0, GL_RGB, GL_UNSIGNED_BYTE, image);
}

int main (int argc, char **argv) {
  static const struct probe_case cases[] = { { "formats", formats }, { "envmodes", env_modes }, { "combine", combine }, { "multitex", multitex }, { "texgen", texgen },
    { "wrapfilter", wrap_filter }, { "mipmaps", mipmaps }, { "subcopy", sub_copy }, { "pixelstore", pixelstore }, { "targets", other_targets }, { "compressed", compressed }, { "texobjects", objects }, { "wrapchange", before_and_after }, { "texturezero", texture_zero } };
  return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, reset_state);
}
