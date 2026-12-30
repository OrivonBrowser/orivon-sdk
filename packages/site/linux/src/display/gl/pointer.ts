// glVertexAttribPointer as OpenGL ES has it. Chromium counts how many vertices a buffer holds for an attribute when the
// buffer is filled, and keeps that count when only the size of an element changes afterwards: every draw is then refused
// ("vertex buffer is not big enough"). Another stride first makes it count again.

const other = (stride: number): number => stride === 4 ? 8 : 4

export function pointer (gl: WebGL2RenderingContext, index: number, size: number, type: number, normalized: boolean, stride: number, offset: number): void {
  gl.vertexAttribPointer(index, size, type, normalized, other(stride), offset)
  gl.vertexAttribPointer(index, size, type, normalized, stride, offset)
}

export function integerPointer (gl: WebGL2RenderingContext, index: number, size: number, type: number, stride: number, offset: number): void {
  gl.vertexAttribIPointer(index, size, type, other(stride), offset)
  gl.vertexAttribIPointer(index, size, type, stride, offset)
}
