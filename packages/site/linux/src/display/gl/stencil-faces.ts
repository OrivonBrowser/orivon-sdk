// OpenGL gives the front and the back of a triangle a stencil reference and masks each; WebGL draws only where both are
// the same. Such a draw is made twice, each time with one face's values on both and the other face culled. Within one
// draw call every front face is then written before any back face, which shows where the two overlap and the order of
// their stencil operations matters.
const TRIANGLES = 4, TRIANGLE_FAN = 6

interface Face { func: number, ref: number, mask: number, write: number }

function faces (gl: WebGL2RenderingContext): [Face, Face] {
  const read = (names: GLenum[]): Face => {
    const [func, ref, mask, write] = names.map(n => gl.getParameter(n) as number)
    return { func: func ?? gl.ALWAYS, ref: ref ?? 0, mask: mask ?? 0, write: write ?? 0 }
  }
  return [
    read([gl.STENCIL_FUNC, gl.STENCIL_REF, gl.STENCIL_VALUE_MASK, gl.STENCIL_WRITEMASK]),
    read([gl.STENCIL_BACK_FUNC, gl.STENCIL_BACK_REF, gl.STENCIL_BACK_VALUE_MASK, gl.STENCIL_BACK_WRITEMASK])
  ]
}

function both (gl: WebGL2RenderingContext, face: GLenum, s: Face): void {
  gl.stencilFuncSeparate(face, s.func, s.ref, s.mask)
  gl.stencilMaskSeparate(face, s.write)
}

/** Makes a draw whose two faces differ; false where it cannot be made so, and nothing was drawn. */
export function drawByFace (gl: WebGL2RenderingContext, mode: number, draw: () => void): boolean {
  // A second draw would capture every vertex again.
  if (gl.getParameter(gl.TRANSFORM_FEEDBACK_ACTIVE) === true && gl.getParameter(gl.TRANSFORM_FEEDBACK_PAUSED) !== true) return false
  const [front, back] = faces(gl)
  const culling = gl.isEnabled(gl.CULL_FACE), culled = gl.getParameter(gl.CULL_FACE_MODE) as number
  const once = (s: Face): void => { both(gl, gl.FRONT_AND_BACK, s); draw() }
  // Points and lines face the front; with one face culled by the program there is one face to draw.
  if (mode < TRIANGLES || mode > TRIANGLE_FAN) once(front)
  else if (culling) once(culled === gl.FRONT ? back : front)
  else {
    gl.enable(gl.CULL_FACE)
    gl.cullFace(gl.BACK)
    once(front)
    gl.cullFace(gl.FRONT)
    once(back)
    gl.disable(gl.CULL_FACE)
    gl.cullFace(culled)
  }
  both(gl, gl.FRONT, front)
  both(gl, gl.BACK, back)
  return true
}
