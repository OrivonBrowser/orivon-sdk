/* The OpenGL 1.x calls the other probes do not make: state is asked back, positions drawn. */
#include "probe.h"

static void rasterpos (void) {
  GLfloat f[4]; GLboolean valid;
  glOrtho (0, 32, 0, 32, -1, 1);
#define AT(t) (glGetFloatv (GL_CURRENT_RASTER_POSITION, f), floats (t, f, 4), glGetBooleanv (GL_CURRENT_RASTER_POSITION_VALID, &valid), VAL (t " valid %d", valid))
  glRasterPos2d (5, 7); AT ("p2d");
  { const GLdouble v[] = { 11, 13 }; glRasterPos2dv (v); AT ("p2dv"); }
  glRasterPos2f (5, 7); AT ("p2f");
  { const GLfloat v[] = { 11, 13 }; glRasterPos2fv (v); AT ("p2fv"); }
  glRasterPos2i (5, 7); AT ("p2i");
  { const GLint v[] = { 11, 13 }; glRasterPos2iv (v); AT ("p2iv"); }
  glRasterPos2s (5, 7); AT ("p2s");
  { const GLshort v[] = { 11, 13 }; glRasterPos2sv (v); AT ("p2sv"); }
  glRasterPos3d (6, 8, 0); AT ("p3d");
  { const GLdouble v[] = { 12, 14, 0 }; glRasterPos3dv (v); AT ("p3dv"); }
  glRasterPos3f (6, 8, 0); AT ("p3f");
  { const GLfloat v[] = { 12, 14, 0 }; glRasterPos3fv (v); AT ("p3fv"); }
  glRasterPos3i (6, 8, 0); AT ("p3i");
  { const GLint v[] = { 12, 14, 0 }; glRasterPos3iv (v); AT ("p3iv"); }
  glRasterPos3s (6, 8, 0); AT ("p3s");
  { const GLshort v[] = { 12, 14, 0 }; glRasterPos3sv (v); AT ("p3sv"); }
  glRasterPos4d (7, 9, 0, 1); AT ("p4d");
  { const GLdouble v[] = { 13, 15, 0, 1 }; glRasterPos4dv (v); AT ("p4dv"); }
  glRasterPos4f (7, 9, 0, 1); AT ("p4f");
  { const GLfloat v[] = { 13, 15, 0, 1 }; glRasterPos4fv (v); AT ("p4fv"); }
  glRasterPos4i (7, 9, 0, 1); AT ("p4i");
  { const GLint v[] = { 13, 15, 0, 1 }; glRasterPos4iv (v); AT ("p4iv"); }
  glRasterPos4s (7, 9, 0, 1); AT ("p4s");
  { const GLshort v[] = { 13, 15, 0, 1 }; glRasterPos4sv (v); AT ("p4sv"); }
  errors ("rasterpos");
}
static void windowpos (void) {
  GLfloat f[4]; GLboolean valid;
  glWindowPos2d (5, 7); AT ("w2d");
  { const GLdouble v[] = { 11, 13 }; glWindowPos2dv (v); AT ("w2dv"); }
  glWindowPos2f (5, 7); AT ("w2f");
  { const GLfloat v[] = { 11, 13 }; glWindowPos2fv (v); AT ("w2fv"); }
  glWindowPos2i (5, 7); AT ("w2i");
  { const GLint v[] = { 11, 13 }; glWindowPos2iv (v); AT ("w2iv"); }
  glWindowPos2s (5, 7); AT ("w2s");
  { const GLshort v[] = { 11, 13 }; glWindowPos2sv (v); AT ("w2sv"); }
  glWindowPos3d (6, 8, 0); AT ("w3d");
  { const GLdouble v[] = { 12, 14, 0 }; glWindowPos3dv (v); AT ("w3dv"); }
  glWindowPos3f (6, 8, 0); AT ("w3f");
  { const GLfloat v[] = { 12, 14, 0 }; glWindowPos3fv (v); AT ("w3fv"); }
  glWindowPos3i (6, 8, 0); AT ("w3i");
  { const GLint v[] = { 12, 14, 0 }; glWindowPos3iv (v); AT ("w3iv"); }
  glWindowPos3s (6, 8, 0); AT ("w3s");
  { const GLshort v[] = { 12, 14, 0 }; glWindowPos3sv (v); AT ("w3sv"); }
  errors ("windowpos");
}
static void secondary (void) {
  GLfloat f[4];
#define SEC(t) (glGetFloatv (GL_CURRENT_SECONDARY_COLOR, f), floats (t, f, 3))
  glSecondaryColor3b (127, 0, 64); SEC ("cb");
  { const GLbyte v[] = { 64, 0, 127 }; glSecondaryColor3bv (v); SEC ("cbv"); }
  glSecondaryColor3d (0.25, 0.5, 0.75); SEC ("cd");
  { const GLdouble v[] = { 0.75, 0.5, 0.25 }; glSecondaryColor3dv (v); SEC ("cdv"); }
  glSecondaryColor3i (2147483647, 0, 1073741824); SEC ("ci");
  { const GLint v[] = { 1073741824, 0, 2147483647 }; glSecondaryColor3iv (v); SEC ("civ"); }
  glSecondaryColor3s (32767, 0, 16384); SEC ("cs");
  { const GLshort v[] = { 16384, 0, 32767 }; glSecondaryColor3sv (v); SEC ("csv"); }
  glSecondaryColor3ub (255, 0, 51); SEC ("cub");
  { const GLubyte v[] = { 51, 0, 255 }; glSecondaryColor3ubv (v); SEC ("cubv"); }
  glSecondaryColor3ui (4294967295u, 0, 858993459u); SEC ("cui");
  { const GLuint v[] = { 858993459u, 0, 4294967295u }; glSecondaryColor3uiv (v); SEC ("cuiv"); }
  glSecondaryColor3us (65535, 0, 13107); SEC ("cus");
  { const GLushort v[] = { 13107, 0, 65535 }; glSecondaryColor3usv (v); SEC ("cusv"); }
  errors ("secondary");
}
static void tex_env_gen (void) {
  GLint i[4];
  GLfloat f[4];
  const GLint env[4] = { 1000000000, 0, 2147483647, 2147483647 }, plane[4] = { 1, 2, 3, 4 };
  glTexEnviv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_COLOR, env);
  glGetTexEnvfv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_COLOR, f), floats ("envcolor", f, 4);
  glTexEnviv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, (const GLint[]) { GL_DECAL });
  glGetTexEnviv (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, i), ints ("envmode", i, 1);
  glTexGenf (GL_S, GL_TEXTURE_GEN_MODE, GL_SPHERE_MAP);
  glGetTexGeniv (GL_S, GL_TEXTURE_GEN_MODE, i), ints ("genmode", i, 1);
  glTexGeniv (GL_T, GL_OBJECT_PLANE, plane);
  glGetTexGenfv (GL_T, GL_OBJECT_PLANE, f), floats ("plane", f, 4);
  glTexGeniv (GL_S, GL_TEXTURE_GEN_MODE, (const GLint[]) { GL_OBJECT_LINEAR });
  GLuint t = checker ();
  const GLint wrap[1] = { GL_CLAMP_TO_EDGE };
  glTexParameteriv (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, wrap);
  glGetTexParameteriv (GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, i), ints ("wrap", i, 1);
  glGetTexLevelParameterfv (GL_TEXTURE_2D, 0, GL_TEXTURE_WIDTH, f), floats ("width", f, 1);
  glGetTexLevelParameterfv (GL_TEXTURE_2D, 0, GL_TEXTURE_HEIGHT, f), floats ("height", f, 1);
  glDeleteTextures (1, &t);
  errors ("tex");
}

static void misc (void) {
  GLdouble d[16];
  GLint i[4];
  glClearColor (0.5f, 0, 0, 1);
  glGetDoublev (GL_COLOR_CLEAR_VALUE, d), VAL ("clear %.3f %.3f", d[0], d[3]);
  glGetDoublev (GL_MODELVIEW_MATRIX, d), VAL ("matrix %.1f %.1f", d[0], d[1]);
  VAL ("error %x", glGetError ());
  glStencilMask (0x0f), glGetIntegerv (GL_STENCIL_WRITEMASK, i), ints ("stencilmask", i, 1), glStencilMask (~0u);
  glDepthMask (GL_FALSE), glGetIntegerv (GL_DEPTH_WRITEMASK, i), ints ("depthmask", i, 1), glDepthMask (GL_TRUE);
  glPixelStoref (GL_UNPACK_ALIGNMENT, 2), glGetIntegerv (GL_UNPACK_ALIGNMENT, i), ints ("alignment", i, 1), glPixelStoref (GL_UNPACK_ALIGNMENT, 4);
  errors ("misc");
}

static void maps (void) {
  static const GLdouble p1[] = { -0.8, -0.8, 0, 0.8, 0.8, 0 }, p2[] = { -0.8, -0.8, 0, -0.8, 0.8, 0, 0.8, -0.8, 0, 0.8, 0.8, 0 };
  GLdouble d[12] = { 0 };
  glMap1d (GL_MAP1_VERTEX_3, 0, 1, 3, 2, p1), glEnable (GL_MAP1_VERTEX_3);
  glMap2d (GL_MAP2_VERTEX_3, 0, 1, 6, 2, 0, 1, 3, 2, p2), glEnable (GL_MAP2_VERTEX_3);
  glGetMapdv (GL_MAP1_VERTEX_3, GL_COEFF, d), VAL ("coeff %.1f %.1f %.1f %.1f %.1f %.1f", d[0], d[1], d[2], d[3], d[4], d[5]);
  glGetMapdv (GL_MAP2_VERTEX_3, GL_ORDER, d), VAL ("order %.0f %.0f", d[0], d[1]);
  glGetMapdv (GL_MAP1_VERTEX_3, GL_DOMAIN, d), VAL ("domain %.0f %.0f", d[0], d[1]);
  glPointSize (4), begin_frame (), glColor3f (1, 1, 0);
  glBegin (GL_POINTS);
  glEvalCoord1d (0.25);
  const GLdouble c1d[] = { 0.75 };
  glEvalCoord1dv (c1d);
  const GLfloat c1f[] = { 0.5f };
  glEvalCoord1fv (c1f);
  glEnd ();
  picture ("coord1");
  glDisable (GL_MAP1_VERTEX_3), begin_frame ();
  glBegin (GL_POINTS);
  glEvalCoord2d (0.25, 0.25);
  const GLdouble c2d[] = { 0.75, 0.25 };
  glEvalCoord2dv (c2d);
  const GLfloat c2f[] = { 0.25f, 0.75f };
  glEvalCoord2fv (c2f);
  glEnd ();
  picture ("coord2");
  begin_frame ();
  glMapGrid2d (4, 0, 1, 4, 0, 1);
  glBegin (GL_POINTS), glEvalPoint2 (2, 2), glEvalPoint2 (4, 4), glEnd ();
  picture ("point2");
  glEnable (GL_MAP1_VERTEX_3), glDisable (GL_MAP2_VERTEX_3), begin_frame ();
  glMapGrid1d (4, 0, 1), glEvalMesh1 (GL_POINT, 0, 4);
  picture ("grid1");
  glDisable (GL_MAP1_VERTEX_3), glPointSize (1);
  errors ("maps");
}

static void pixel_maps (void) {
  const GLuint ui[2] = { 0, 4294967295u };
  const GLushort us[2] = { 0, 65535 };
  GLuint gui[2] = { 5, 5 };
  GLushort gus[2] = { 5, 5 };
  GLfloat f[2] = { 5, 5 };
  glPixelMapuiv (GL_PIXEL_MAP_R_TO_R, 2, ui), glPixelMapusv (GL_PIXEL_MAP_G_TO_G, 2, us);
  glGetPixelMapfv (GL_PIXEL_MAP_R_TO_R, f), floats ("rf", f, 2);
  glGetPixelMapuiv (GL_PIXEL_MAP_R_TO_R, gui), VAL ("rui %u %u", gui[0], gui[1]);
  glGetPixelMapusv (GL_PIXEL_MAP_G_TO_G, gus), VAL ("gus %u %u", gus[0], gus[1]);
  errors ("pixelmaps");
}

static void pointers (void) {
  static const GLfloat at[] = { -1, -1, 1, -1, 1, 1, -1, 1 }, uv[] = { 0, 0, 1, 0, 1, 1, 0, 1 }, nz[] = { 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1 };
  static const GLfloat sec[] = { 0, 0.5f, 0, 0, 0.5f, 0, 0, 0.5f, 0, 0, 0.5f, 0 }, fog[] = { 0, 0, 0, 0 };
  static const GLubyte edge[] = { 1, 1, 1, 1 };
  static const GLfloat idx[] = { 0, 0, 0, 0 };
  GLuint t = checker ();
  void *p = NULL;
  glEnable (GL_TEXTURE_2D);
  glVertexPointer (2, GL_FLOAT, 0, at), glEnableClientState (GL_VERTEX_ARRAY);
  glClientActiveTexture (GL_TEXTURE0), glTexCoordPointer (2, GL_FLOAT, 0, uv), glEnableClientState (GL_TEXTURE_COORD_ARRAY);
  glNormalPointer (GL_FLOAT, 0, nz), glEnableClientState (GL_NORMAL_ARRAY);
  glSecondaryColorPointer (3, GL_FLOAT, 0, sec), glEnableClientState (GL_SECONDARY_COLOR_ARRAY), glEnable (GL_COLOR_SUM);
  glFogCoordPointer (GL_FLOAT, 0, fog), glEnableClientState (GL_FOG_COORD_ARRAY);
  glEdgeFlagPointer (0, edge), glIndexPointer (GL_FLOAT, 0, idx);
  glGetPointerv (GL_NORMAL_ARRAY_POINTER, &p), VAL ("normal pointer %d", p == nz);
  glGetPointerv (GL_TEXTURE_COORD_ARRAY_POINTER, &p), VAL ("texcoord pointer %d", p == uv);
  glDrawArrays (GL_TRIANGLE_FAN, 0, 4), picture ("arrays");
  glDisableClientState (GL_VERTEX_ARRAY), glDisableClientState (GL_TEXTURE_COORD_ARRAY), glDisableClientState (GL_NORMAL_ARRAY);
  glDisableClientState (GL_SECONDARY_COLOR_ARRAY), glDisableClientState (GL_FOG_COORD_ARRAY), glDisable (GL_COLOR_SUM), glDisable (GL_TEXTURE_2D);
  glDeleteTextures (1, &t);
  errors ("pointers");
  GLuint b;
  glGenBuffers (1, &b), glBindBuffer (GL_ARRAY_BUFFER, b), glBufferData (GL_ARRAY_BUFFER, 16, NULL, GL_STATIC_DRAW);
  glGetBufferPointerv (GL_ARRAY_BUFFER, GL_BUFFER_MAP_POINTER, &p), VAL ("unmapped %d", p == NULL);
  void *m = glMapBuffer (GL_ARRAY_BUFFER, GL_WRITE_ONLY);
  glGetBufferPointerv (GL_ARRAY_BUFFER, GL_BUFFER_MAP_POINTER, &p), VAL ("mapped %d", p == m && m);
  glUnmapBuffer (GL_ARRAY_BUFFER), glBindBuffer (GL_ARRAY_BUFFER, 0), glDeleteBuffers (1, &b);
  errors ("bufferpointer");
}

/* One and three dimensional compressed textures: Mesa takes no S3TC there, so the error is the answer. */
static void compressed (void) {
  static const unsigned char block[64];
  unsigned char out[64] = { 0 };
  GLuint t;
  glGenTextures (1, &t), glBindTexture (GL_TEXTURE_1D, t);
  glCompressedTexImage1D (GL_TEXTURE_1D, 0, GL_COMPRESSED_RGBA_S3TC_DXT5_EXT, 4, 0, 16, block), VAL ("1d refused %d", glGetError () != 0);
  glCompressedTexSubImage1D (GL_TEXTURE_1D, 0, 0, 4, GL_COMPRESSED_RGBA_S3TC_DXT5_EXT, 16, block), VAL ("sub1d refused %d", glGetError () != 0);
  glBindTexture (GL_TEXTURE_3D, t + 1);
  glCompressedTexImage3D (GL_TEXTURE_3D, 0, GL_COMPRESSED_RGBA_S3TC_DXT5_EXT, 4, 4, 1, 0, 16, block), VAL ("3d refused %d", glGetError () != 0);
  glCompressedTexSubImage3D (GL_TEXTURE_3D, 0, 0, 0, 0, 4, 4, 1, GL_COMPRESSED_RGBA_S3TC_DXT5_EXT, 16, block), VAL ("sub3d refused %d", glGetError () != 0);
  glBindTexture (GL_TEXTURE_2D, t + 2);
  glGetCompressedTexImage (GL_TEXTURE_2D, 0, out), VAL ("get refused %d", glGetError () != 0);
  glDeleteTextures (1, &t);
}

int main (int argc, char **argv) {
  static const struct probe_case list[] = { { "rasterpos", rasterpos }, { "windowpos", windowpos }, { "secondary", secondary }, { "tex_env_gen", tex_env_gen }, { "misc", misc }, { "maps", maps }, { "pixel_maps", pixel_maps }, { "pointers", pointers }, { "compressed", compressed } };
  return probe_main (argc, argv, list, 9, NULL);
}
