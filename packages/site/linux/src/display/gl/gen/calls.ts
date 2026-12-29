// Written by gpu/gl/gen.mjs from gl.xml. Do not edit.
import type { Table } from '../wire.ts'
import { OP } from './ops.ts'

export function scalarCalls (t: Table): void {
  t[OP.glActiveTexture] = { words: 1, run: (c, a) => c.gl.activeTexture(a.u(0)) }
  t[OP.glAttachShader] = { words: 2, run: (c, a) => c.gl.attachShader(c.program(a.u(0)), c.shader(a.u(1))) }
  t[OP.glBindBuffer] = { words: 2, run: (c, a) => c.gl.bindBuffer(a.u(0), c.buffer(a.u(1))) }
  t[OP.glBindFramebuffer] = { words: 2, run: (c, a) => c.gl.bindFramebuffer(a.u(0), c.framebuffer(a.u(1))) }
  t[OP.glBindRenderbuffer] = { words: 2, run: (c, a) => c.gl.bindRenderbuffer(a.u(0), c.renderbuffer(a.u(1))) }
  t[OP.glBindTexture] = { words: 2, run: (c, a) => c.gl.bindTexture(a.u(0), c.texture(a.u(1))) }
  t[OP.glBlendColor] = { words: 4, run: (c, a) => c.gl.blendColor(a.f(0), a.f(1), a.f(2), a.f(3)) }
  t[OP.glBlendEquation] = { words: 1, run: (c, a) => c.gl.blendEquation(a.u(0)) }
  t[OP.glBlendEquationSeparate] = { words: 2, run: (c, a) => c.gl.blendEquationSeparate(a.u(0), a.u(1)) }
  t[OP.glBlendFunc] = { words: 2, run: (c, a) => c.gl.blendFunc(a.u(0), a.u(1)) }
  t[OP.glBlendFuncSeparate] = { words: 4, run: (c, a) => c.gl.blendFuncSeparate(a.u(0), a.u(1), a.u(2), a.u(3)) }
  t[OP.glClear] = { words: 1, run: (c, a) => c.gl.clear(a.u(0)) }
  t[OP.glClearColor] = { words: 4, run: (c, a) => c.gl.clearColor(a.f(0), a.f(1), a.f(2), a.f(3)) }
  t[OP.glClearDepthf] = { words: 1, run: (c, a) => c.gl.clearDepth(a.f(0)) }
  t[OP.glClearStencil] = { words: 1, run: (c, a) => c.gl.clearStencil(a.i(0)) }
  t[OP.glColorMask] = { words: 4, run: (c, a) => c.gl.colorMask(a.u(0) !== 0, a.u(1) !== 0, a.u(2) !== 0, a.u(3) !== 0) }
  t[OP.glCompileShader] = { words: 1, run: (c, a) => c.gl.compileShader(c.shader(a.u(0))) }
  t[OP.glCopyTexImage2D] = { words: 8, run: (c, a) => c.gl.copyTexImage2D(a.u(0), a.i(1), a.u(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7)) }
  t[OP.glCopyTexSubImage2D] = { words: 8, run: (c, a) => c.gl.copyTexSubImage2D(a.u(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7)) }
  t[OP.glCullFace] = { words: 1, run: (c, a) => c.gl.cullFace(a.u(0)) }
  t[OP.glDeleteProgram] = { words: 1, run: (c, a) => c.gl.deleteProgram(c.program(a.u(0))) }
  t[OP.glDeleteShader] = { words: 1, run: (c, a) => c.gl.deleteShader(c.shader(a.u(0))) }
  t[OP.glDepthFunc] = { words: 1, run: (c, a) => c.gl.depthFunc(a.u(0)) }
  t[OP.glDepthMask] = { words: 1, run: (c, a) => c.gl.depthMask(a.u(0) !== 0) }
  t[OP.glDepthRangef] = { words: 2, run: (c, a) => c.gl.depthRange(a.f(0), a.f(1)) }
  t[OP.glDetachShader] = { words: 2, run: (c, a) => c.gl.detachShader(c.program(a.u(0)), c.shader(a.u(1))) }
  t[OP.glDisable] = { words: 1, run: (c, a) => c.gl.disable(a.u(0)) }
  t[OP.glDisableVertexAttribArray] = { words: 1, run: (c, a) => c.gl.disableVertexAttribArray(a.u(0)) }
  t[OP.glEnable] = { words: 1, run: (c, a) => c.gl.enable(a.u(0)) }
  t[OP.glEnableVertexAttribArray] = { words: 1, run: (c, a) => c.gl.enableVertexAttribArray(a.u(0)) }
  t[OP.glFlush] = { words: 0, run: (c, a) => c.gl.flush() }
  t[OP.glFramebufferRenderbuffer] = { words: 4, run: (c, a) => c.gl.framebufferRenderbuffer(a.u(0), a.u(1), a.u(2), c.renderbuffer(a.u(3))) }
  t[OP.glFramebufferTexture2D] = { words: 5, run: (c, a) => c.gl.framebufferTexture2D(a.u(0), a.u(1), a.u(2), c.texture(a.u(3)), a.i(4)) }
  t[OP.glFrontFace] = { words: 1, run: (c, a) => c.gl.frontFace(a.u(0)) }
  t[OP.glGenerateMipmap] = { words: 1, run: (c, a) => c.gl.generateMipmap(a.u(0)) }
  t[OP.glHint] = { words: 2, run: (c, a) => c.gl.hint(a.u(0), a.u(1)) }
  t[OP.glLineWidth] = { words: 1, run: (c, a) => c.gl.lineWidth(a.f(0)) }
  t[OP.glLinkProgram] = { words: 1, run: (c, a) => c.gl.linkProgram(c.program(a.u(0))) }
  t[OP.glPixelStorei] = { words: 2, run: (c, a) => c.gl.pixelStorei(a.u(0), a.i(1)) }
  t[OP.glPolygonOffset] = { words: 2, run: (c, a) => c.gl.polygonOffset(a.f(0), a.f(1)) }
  t[OP.glRenderbufferStorage] = { words: 4, run: (c, a) => c.gl.renderbufferStorage(a.u(0), a.u(1), a.i(2), a.i(3)) }
  t[OP.glSampleCoverage] = { words: 2, run: (c, a) => c.gl.sampleCoverage(a.f(0), a.u(1) !== 0) }
  t[OP.glScissor] = { words: 4, run: (c, a) => c.gl.scissor(a.i(0), a.i(1), a.i(2), a.i(3)) }
  t[OP.glStencilFunc] = { words: 3, run: (c, a) => c.gl.stencilFunc(a.u(0), a.i(1), a.u(2)) }
  t[OP.glStencilFuncSeparate] = { words: 4, run: (c, a) => c.gl.stencilFuncSeparate(a.u(0), a.u(1), a.i(2), a.u(3)) }
  t[OP.glStencilMask] = { words: 1, run: (c, a) => c.gl.stencilMask(a.u(0)) }
  t[OP.glStencilMaskSeparate] = { words: 2, run: (c, a) => c.gl.stencilMaskSeparate(a.u(0), a.u(1)) }
  t[OP.glStencilOp] = { words: 3, run: (c, a) => c.gl.stencilOp(a.u(0), a.u(1), a.u(2)) }
  t[OP.glStencilOpSeparate] = { words: 4, run: (c, a) => c.gl.stencilOpSeparate(a.u(0), a.u(1), a.u(2), a.u(3)) }
  t[OP.glTexParameterf] = { words: 3, run: (c, a) => c.gl.texParameterf(a.u(0), a.u(1), a.f(2)) }
  t[OP.glTexParameteri] = { words: 3, run: (c, a) => c.gl.texParameteri(a.u(0), a.u(1), a.i(2)) }
  t[OP.glUniform1f] = { words: 2, run: (c, a) => c.gl.uniform1f(c.location(a.i(0)), a.f(1)) }
  t[OP.glUniform1i] = { words: 2, run: (c, a) => c.gl.uniform1i(c.location(a.i(0)), a.i(1)) }
  t[OP.glUniform2f] = { words: 3, run: (c, a) => c.gl.uniform2f(c.location(a.i(0)), a.f(1), a.f(2)) }
  t[OP.glUniform2i] = { words: 3, run: (c, a) => c.gl.uniform2i(c.location(a.i(0)), a.i(1), a.i(2)) }
  t[OP.glUniform3f] = { words: 4, run: (c, a) => c.gl.uniform3f(c.location(a.i(0)), a.f(1), a.f(2), a.f(3)) }
  t[OP.glUniform3i] = { words: 4, run: (c, a) => c.gl.uniform3i(c.location(a.i(0)), a.i(1), a.i(2), a.i(3)) }
  t[OP.glUniform4f] = { words: 5, run: (c, a) => c.gl.uniform4f(c.location(a.i(0)), a.f(1), a.f(2), a.f(3), a.f(4)) }
  t[OP.glUniform4i] = { words: 5, run: (c, a) => c.gl.uniform4i(c.location(a.i(0)), a.i(1), a.i(2), a.i(3), a.i(4)) }
  t[OP.glUseProgram] = { words: 1, run: (c, a) => c.gl.useProgram(c.programOrNull(a.u(0))) }
  t[OP.glValidateProgram] = { words: 1, run: (c, a) => c.gl.validateProgram(c.program(a.u(0))) }
  t[OP.glVertexAttrib1f] = { words: 2, run: (c, a) => c.gl.vertexAttrib1f(a.u(0), a.f(1)) }
  t[OP.glVertexAttrib2f] = { words: 3, run: (c, a) => c.gl.vertexAttrib2f(a.u(0), a.f(1), a.f(2)) }
  t[OP.glVertexAttrib3f] = { words: 4, run: (c, a) => c.gl.vertexAttrib3f(a.u(0), a.f(1), a.f(2), a.f(3)) }
  t[OP.glVertexAttrib4f] = { words: 5, run: (c, a) => c.gl.vertexAttrib4f(a.u(0), a.f(1), a.f(2), a.f(3), a.f(4)) }
  t[OP.glViewport] = { words: 4, run: (c, a) => c.gl.viewport(a.i(0), a.i(1), a.i(2), a.i(3)) }
  t[OP.glReadBuffer] = { words: 1, run: (c, a) => c.gl.readBuffer(a.u(0)) }
  t[OP.glCopyTexSubImage3D] = { words: 9, run: (c, a) => c.gl.copyTexSubImage3D(a.u(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7), a.i(8)) }
  t[OP.glBeginQuery] = { words: 2, run: (c, a) => c.gl.beginQuery(a.u(0), c.query(a.u(1)) as WebGLQuery) }
  t[OP.glEndQuery] = { words: 1, run: (c, a) => c.gl.endQuery(a.u(0)) }
  t[OP.glBlitFramebuffer] = { words: 10, run: (c, a) => c.gl.blitFramebuffer(a.i(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7), a.u(8), a.u(9)) }
  t[OP.glRenderbufferStorageMultisample] = { words: 5, run: (c, a) => c.gl.renderbufferStorageMultisample(a.u(0), a.i(1), a.u(2), a.i(3), a.i(4)) }
  t[OP.glFramebufferTextureLayer] = { words: 5, run: (c, a) => c.gl.framebufferTextureLayer(a.u(0), a.u(1), c.texture(a.u(2)), a.i(3), a.i(4)) }
  t[OP.glBindVertexArray] = { words: 1, run: (c, a) => c.gl.bindVertexArray(c.vertexArray(a.u(0))) }
  t[OP.glBeginTransformFeedback] = { words: 1, run: (c, a) => c.gl.beginTransformFeedback(a.u(0)) }
  t[OP.glEndTransformFeedback] = { words: 0, run: (c, a) => c.gl.endTransformFeedback() }
  t[OP.glBindBufferRange] = { words: 5, run: (c, a) => c.gl.bindBufferRange(a.u(0), a.u(1), c.buffer(a.u(2)), a.i(3), a.i(4)) }
  t[OP.glBindBufferBase] = { words: 3, run: (c, a) => c.gl.bindBufferBase(a.u(0), a.u(1), c.buffer(a.u(2))) }
  t[OP.glVertexAttribI4i] = { words: 5, run: (c, a) => c.gl.vertexAttribI4i(a.u(0), a.i(1), a.i(2), a.i(3), a.i(4)) }
  t[OP.glVertexAttribI4ui] = { words: 5, run: (c, a) => c.gl.vertexAttribI4ui(a.u(0), a.u(1), a.u(2), a.u(3), a.u(4)) }
  t[OP.glUniform1ui] = { words: 2, run: (c, a) => c.gl.uniform1ui(c.location(a.i(0)), a.u(1)) }
  t[OP.glUniform2ui] = { words: 3, run: (c, a) => c.gl.uniform2ui(c.location(a.i(0)), a.u(1), a.u(2)) }
  t[OP.glUniform3ui] = { words: 4, run: (c, a) => c.gl.uniform3ui(c.location(a.i(0)), a.u(1), a.u(2), a.u(3)) }
  t[OP.glUniform4ui] = { words: 5, run: (c, a) => c.gl.uniform4ui(c.location(a.i(0)), a.u(1), a.u(2), a.u(3), a.u(4)) }
  t[OP.glClearBufferfi] = { words: 4, run: (c, a) => c.gl.clearBufferfi(a.u(0), a.i(1), a.f(2), a.i(3)) }
  t[OP.glCopyBufferSubData] = { words: 5, run: (c, a) => c.gl.copyBufferSubData(a.u(0), a.u(1), a.i(2), a.i(3), a.i(4)) }
  t[OP.glUniformBlockBinding] = { words: 3, run: (c, a) => c.gl.uniformBlockBinding(c.program(a.u(0)), a.u(1), a.u(2)) }
  t[OP.glBindSampler] = { words: 2, run: (c, a) => c.gl.bindSampler(a.u(0), c.sampler(a.u(1)) as WebGLSampler) }
  t[OP.glSamplerParameteri] = { words: 3, run: (c, a) => c.gl.samplerParameteri(c.sampler(a.u(0)) as WebGLSampler, a.u(1), a.i(2)) }
  t[OP.glSamplerParameterf] = { words: 3, run: (c, a) => c.gl.samplerParameterf(c.sampler(a.u(0)) as WebGLSampler, a.u(1), a.f(2)) }
  t[OP.glVertexAttribDivisor] = { words: 2, run: (c, a) => c.gl.vertexAttribDivisor(a.u(0), a.u(1)) }
  t[OP.glBindTransformFeedback] = { words: 2, run: (c, a) => c.gl.bindTransformFeedback(a.u(0), c.transformFeedback(a.u(1))) }
  t[OP.glPauseTransformFeedback] = { words: 0, run: (c, a) => c.gl.pauseTransformFeedback() }
  t[OP.glResumeTransformFeedback] = { words: 0, run: (c, a) => c.gl.resumeTransformFeedback() }
  t[OP.glProgramParameteri] = { words: 3, run: () => {} } // a hint about binaries, which there are none of
  t[OP.glTexStorage2D] = { words: 5, run: (c, a) => c.gl.texStorage2D(a.u(0), a.i(1), a.u(2), a.i(3), a.i(4)) }
  t[OP.glTexStorage3D] = { words: 6, run: (c, a) => c.gl.texStorage3D(a.u(0), a.i(1), a.u(2), a.i(3), a.i(4), a.i(5)) }
}
