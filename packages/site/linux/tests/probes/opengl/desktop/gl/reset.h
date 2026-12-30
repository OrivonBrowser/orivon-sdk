/* The state the cases touch, put back by the calls that set it, so that one case cannot colour the next. */
static void reset_state (void) {
  static const GLenum caps[] = { GL_ALPHA_TEST, GL_BLEND, GL_COLOR_LOGIC_OP, GL_COLOR_MATERIAL, GL_CULL_FACE, GL_DEPTH_TEST, GL_FOG,
    GL_LIGHTING, GL_LIGHT0, GL_LIGHT1, GL_LINE_SMOOTH, GL_LINE_STIPPLE, GL_NORMALIZE, GL_RESCALE_NORMAL, GL_POLYGON_OFFSET_FILL,
    GL_POLYGON_OFFSET_LINE, GL_POLYGON_STIPPLE, GL_SCISSOR_TEST, GL_STENCIL_TEST, GL_TEXTURE_1D, GL_TEXTURE_2D, GL_TEXTURE_3D,
    GL_TEXTURE_CUBE_MAP, GL_TEXTURE_GEN_S, GL_TEXTURE_GEN_T, GL_TEXTURE_GEN_R, GL_CLIP_PLANE0, GL_CLIP_PLANE1, GL_COLOR_SUM,
    GL_POINT_SMOOTH, GL_POINT_SPRITE, GL_VERTEX_PROGRAM_POINT_SIZE, GL_AUTO_NORMAL, GL_MAP1_VERTEX_3, GL_MAP2_VERTEX_3, GL_MAP1_COLOR_4,
    GL_SAMPLE_COVERAGE, GL_SAMPLE_ALPHA_TO_COVERAGE };
  static const GLenum arrays[] = { GL_VERTEX_ARRAY, GL_COLOR_ARRAY, GL_NORMAL_ARRAY, GL_TEXTURE_COORD_ARRAY, GL_INDEX_ARRAY, GL_EDGE_FLAG_ARRAY, GL_FOG_COORD_ARRAY, GL_SECONDARY_COLOR_ARRAY };
  glUseProgram (0);
  glBindBuffer (GL_ARRAY_BUFFER, 0), glBindBuffer (GL_ELEMENT_ARRAY_BUFFER, 0), glBindBuffer (GL_PIXEL_UNPACK_BUFFER, 0), glBindBuffer (GL_PIXEL_PACK_BUFFER, 0);
  glActiveTexture (GL_TEXTURE1), glDisable (GL_TEXTURE_2D), glBindTexture (GL_TEXTURE_2D, 0), glTexEnvi (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE);
  glActiveTexture (GL_TEXTURE0), glClientActiveTexture (GL_TEXTURE0);
  for (unsigned i = 0; i < sizeof caps / sizeof *caps; i++) glDisable (caps[i]);
  for (unsigned i = 0; i < sizeof arrays / sizeof *arrays; i++) glDisableClientState (arrays[i]);
  for (GLuint i = 0; i < 8; i++) glDisableVertexAttribArray (i);
  glBindTexture (GL_TEXTURE_1D, 0), glBindTexture (GL_TEXTURE_2D, 0), glBindTexture (GL_TEXTURE_3D, 0), glBindTexture (GL_TEXTURE_CUBE_MAP, 0);
  glTexEnvi (GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE);
  glBlendFunc (GL_ONE, GL_ZERO), glBlendEquation (GL_FUNC_ADD);
  glDepthFunc (GL_LESS), glDepthMask (GL_TRUE), glColorMask (1, 1, 1, 1), glStencilFunc (GL_ALWAYS, 0, ~0u), glStencilOp (GL_KEEP, GL_KEEP, GL_KEEP), glStencilMask (~0u);
  glAlphaFunc (GL_ALWAYS, 0), glCullFace (GL_BACK), glFrontFace (GL_CCW), glPolygonMode (GL_FRONT_AND_BACK, GL_FILL), glShadeModel (GL_SMOOTH);
  glMatrixMode (GL_TEXTURE), glLoadIdentity (), glMatrixMode (GL_PROJECTION), glLoadIdentity (), glMatrixMode (GL_MODELVIEW), glLoadIdentity ();
  glColor4f (1, 1, 1, 1), glNormal3f (0, 0, 1), glTexCoord4f (0, 0, 0, 1), glSecondaryColor3f (0, 0, 0), glFogCoordf (0);
  glLineWidth (1), glPointSize (1), glPixelZoom (1, 1), glListBase (0);
  glPixelStorei (GL_UNPACK_ALIGNMENT, 4), glPixelStorei (GL_PACK_ALIGNMENT, 4), glPixelStorei (GL_UNPACK_ROW_LENGTH, 0), glPixelStorei (GL_UNPACK_SKIP_PIXELS, 0), glPixelStorei (GL_UNPACK_SKIP_ROWS, 0);
  glFogi (GL_FOG_MODE, GL_EXP), glFogf (GL_FOG_DENSITY, 1), glFogf (GL_FOG_START, 0), glFogf (GL_FOG_END, 1), glFogi (GL_FOG_COORD_SRC, GL_FRAGMENT_DEPTH);
  GLfloat black[] = { 0, 0, 0, 0 };
  glFogfv (GL_FOG_COLOR, black);
  glWindowPos2i (0, 0);
  while (glGetError ()) {}
}
