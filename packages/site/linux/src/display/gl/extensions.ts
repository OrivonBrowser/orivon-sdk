// The OpenGL ES extensions that are true of this WebGL2 context. Asking WebGL for one also turns it on.
const ALWAYS = ['GL_OES_vertex_array_object', 'GL_OES_texture_npot', 'GL_OES_element_index_uint', 'GL_OES_depth_texture', 'GL_OES_packed_depth_stencil',
  'GL_OES_depth24', 'GL_OES_rgb8_rgba8', 'GL_OES_texture_float', 'GL_OES_texture_half_float', 'GL_OES_texture_half_float_linear', 'GL_EXT_unpack_subimage',
  'GL_OES_EGL_image', 'GL_EXT_draw_buffers', 'GL_EXT_draw_instanced', 'GL_EXT_instanced_arrays', 'GL_EXT_map_buffer_range', 'GL_OES_mapbuffer', 'GL_EXT_discard_framebuffer', 'GL_OES_standard_derivatives', 'GL_KHR_context_flush_control',
  'GL_EXT_texture_format_BGRA8888', 'GL_EXT_read_format_bgra', 'GL_EXT_texture_rg']

const WHEN_THERE: Array<[string, string]> = [
  ['EXT_color_buffer_float', 'GL_EXT_color_buffer_float'], ['EXT_color_buffer_half_float', 'GL_EXT_color_buffer_half_float'],
  ['EXT_float_blend', 'GL_EXT_float_blend'], ['OES_texture_float_linear', 'GL_OES_texture_float_linear'],
  ['EXT_texture_filter_anisotropic', 'GL_EXT_texture_filter_anisotropic'], ['WEBGL_compressed_texture_etc', 'GL_OES_compressed_ETC2_RGB8_texture'],
  ['WEBGL_compressed_texture_s3tc', 'GL_EXT_texture_compression_s3tc'], ['WEBGL_compressed_texture_astc', 'GL_KHR_texture_compression_astc_ldr'],
  ['EXT_texture_compression_bptc', 'GL_EXT_texture_compression_bptc'], ['EXT_texture_compression_rgtc', 'GL_EXT_texture_compression_rgtc'],
]

export function extensionsFor (gl: WebGL2RenderingContext): string[] {
  return [...ALWAYS, ...WHEN_THERE.filter(([web]) => gl.getExtension(web) !== null).map(([, es]) => es)]
}
