// What the two ways into a texture cost: from a shared WebAssembly memory, and from a bitmap of another canvas.
const WIDTH = 1920
const HEIGHT = 1080

function median (values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round((sorted[sorted.length >> 1] ?? 0) * 100) / 100
}

onmessage = (event: MessageEvent<{ id: number }>) => {
  const results: Record<string, number | string> = {}
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
  const gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true, antialias: false, depth: false })
  if (!gl) { postMessage({ id: event.data.id, results: { error: 'no webgl2' } }); return }
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  results['renderer'] = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  const memory = new WebAssembly.Memory({ initial: 256, maximum: 512, shared: true })
  const bytes = new Uint8Array(memory.buffer)
  const offset = 65536
  for (let i = 0; i < WIDTH * HEIGHT * 4; i++) bytes[offset + i] = i * 31
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, WIDTH, HEIGHT)
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  const pixel = new Uint8Array(4)
  const wait = (): void => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel) }
  const time = (name: string, run: (turn: number) => void, rounds = 40): void => {
    const all: number[] = []
    for (let turn = 0; turn < rounds; turn++) { const start = performance.now(); run(turn); wait(); all.push(performance.now() - start) }
    results[name] = median(all)
  }
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, WIDTH)
  const scratch = new Uint8Array(WIDTH * HEIGHT * 4)
  time('whole, straight from the shared memory', () => { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, bytes, offset) })
  time('whole, copied first', () => { scratch.set(bytes.subarray(offset, offset + WIDTH * HEIGHT * 4)); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, scratch) })
  const at = offset + (300 * WIDTH + 500) * 4
  time('200x40, straight from the shared memory', () => { gl.texSubImage2D(gl.TEXTURE_2D, 0, 500, 300, 200, 40, gl.RGBA, gl.UNSIGNED_BYTE, bytes, at) }, 200)
  time('200x40, rows copied first', () => {
    for (let y = 0; y < 40; y++) scratch.set(bytes.subarray(at + y * WIDTH * 4, at + y * WIDTH * 4 + 800), y * 800)
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 200)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 500, 300, 200, 40, gl.RGBA, gl.UNSIGNED_BYTE, scratch)
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, WIDTH)
  }, 200)
  results['error after uploads'] = gl.getError()
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
  const other = new OffscreenCanvas(WIDTH, HEIGHT)
  const painter = other.getContext('webgl2')
  if (!painter) return
  const bitmaps: ImageBitmap[] = []
  for (let i = 0; i < 40; i++) { painter.clearColor(i / 40, 0.5, 0.5, 1); painter.clear(painter.COLOR_BUFFER_BIT); bitmaps.push(other.transferToImageBitmap()) }
  const loose = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, loose)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  time('texImage2D of a 1920x1080 bitmap', (turn) => { const bitmap = bitmaps[turn]; if (bitmap) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap) })
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WIDTH, HEIGHT, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  time('texSubImage2D of a 1920x1080 bitmap, the texture kept', (turn) => { const bitmap = bitmaps[turn]; if (bitmap) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bitmap) })
  results['error after bitmaps'] = gl.getError()
  onePicture(gl, results)
  postMessage({ id: event.data.id, results })
}

/** One picture over the whole canvas: a textured rectangle, or a copy that runs no shader. */
function onePicture (gl: WebGL2RenderingContext, results: Record<string, number | string>): void {
  const program = gl.createProgram()
  const sources = [
    [gl.VERTEX_SHADER, '#version 300 es\nout vec2 at; void main () { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = c; gl_Position = vec4(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0); }'],
    [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; uniform sampler2D picture; in vec2 at; out vec4 colour; void main () { colour = texture(picture, at); }']
  ] as const
  for (const [kind, source] of sources) {
    const shader = gl.createShader(kind) as WebGLShader
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, WIDTH, HEIGHT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame)
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  gl.viewport(0, 0, WIDTH, HEIGHT)
  const pixel = new Uint8Array(4)
  const time = (name: string, run: () => void): void => {
    const all: number[] = []
    for (let turn = 0; turn < 30; turn++) {
      const start = performance.now()
      run()
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      all.push(performance.now() - start)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame)
    }
    results[name] = median(all)
  }
  time('one picture on the canvas, a textured rectangle', () => { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) })
  time('one picture on the canvas, blitFramebuffer', () => { gl.blitFramebuffer(0, 0, WIDTH, HEIGHT, 0, HEIGHT, WIDTH, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST) })
  results['error after one picture'] = gl.getError()
}
