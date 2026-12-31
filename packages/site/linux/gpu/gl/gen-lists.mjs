// What gen.mjs must not write whole, and what has an opcode with no call of its own.

/** Calls of plain numbers that the library does more about than send. */
export const BY_HAND = new Set(['glDrawArrays', 'glDrawArraysInstanced', 'glFinish', 'glClientWaitSync', 'glWaitSync', 'glDeleteSync', 'glReleaseShaderCompiler', 'glFlushMappedBufferRange', 'glCopyBufferSubData'])

/** Written whole, after the library has noted what the call changes (orivon_gl_track_<name>). */
export const TRACKED = new Set(['glBindBuffer', 'glBindBufferBase', 'glBindBufferRange', 'glBindVertexArray', 'glBindFramebuffer', 'glBindTexture', 'glBindRenderbuffer',
  'glPixelStorei', 'glVertexAttribDivisor', 'glEnableVertexAttribArray', 'glDisableVertexAttribArray', 'glLinkProgram', 'glDeleteProgram',
  'glEnable', 'glDisable', 'glViewport', 'glScissor', 'glColorMask', 'glClearColor', 'glClearDepthf', 'glClearStencil', 'glBlendColor', 'glBlendFunc', 'glBlendFuncSeparate', 'glBlendEquation', 'glBlendEquationSeparate', 'glCullFace', 'glFrontFace', 'glDepthFunc', 'glDepthMask', 'glDepthRangef', 'glLineWidth', 'glPolygonOffset', 'glStencilFunc', 'glStencilFuncSeparate', 'glStencilMask', 'glStencilMaskSeparate', 'glStencilOp', 'glStencilOpSeparate', 'glActiveTexture', 'glBindSampler', 'glUseProgram'])

export const EXTRA_OPS = ['CreateContext', 'DestroyContext', 'MakeCurrent', 'DestroySurface', 'SurfaceSize', 'Swap', 'Get', 'DeleteNamed', 'ImageCreate', 'ImageDestroy', 'ImageTarget', 'FenceCreate']

export const DESKTOP_BY_HAND = []
