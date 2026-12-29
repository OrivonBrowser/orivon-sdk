// Draws a title bar with the browser's own text, once for each title, width and state, and keeps it as a texture.
import { BUTTON_WIDTH, TITLE_HEIGHT } from './frame.js'

export const SIDE_COLOUR: readonly [number, number, number] = [0.69, 0.69, 0.69]

interface Bar { key: string, handle: WebGLTexture, width: number, height: number }

export class TitleBars {
  private readonly bars = new Map<number, Bar>()
  private readonly gl: WebGL2RenderingContext

  constructor (gl: WebGL2RenderingContext) { this.gl = gl }

  /** The texture of this window's bar, `width` x `height` device pixels. */
  get (window: number, name: string, active: boolean, across: number, height: number): { handle: WebGLTexture, key: string } {
    // A program names its title and its size: neither may make the texture fail.
    const title = name.slice(0, 256)
    const width = Math.max(1, Math.min(8192, across))
    const key = `${width}x${height}:${Number(active)}:${title}`
    const old = this.bars.get(window)
    if (old?.key === key) return old
    const { gl } = this
    if (old) gl.deleteTexture(old.handle)
    const handle = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, handle)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint(title, active, width, height))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    const bar = { key, handle, width, height }
    this.bars.set(window, bar)
    return bar
  }

  keep (windows: ReadonlySet<number>): void {
    for (const [window, bar] of this.bars) {
      if (windows.has(window)) continue
      this.gl.deleteTexture(bar.handle)
      this.bars.delete(window)
    }
  }

  /** After a lost context the textures are gone already. */
  forget (): void { this.bars.clear() }
}

function paint (title: string, active: boolean, width: number, height: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height)
  const pen = canvas.getContext('2d')
  if (!pen) return canvas
  const scale = height / TITLE_HEIGHT
  pen.fillStyle = active ? '#dedddc' : '#f4f3f2'
  pen.fillRect(0, 0, width, height)
  pen.fillStyle = '#b0b0b0'
  pen.fillRect(0, height - 1, width, 1)
  pen.scale(scale, scale)
  const across = width / scale
  const ink = active ? '#2e3436' : '#929595'
  pen.strokeStyle = ink
  pen.lineWidth = 1.5
  const middle = TITLE_HEIGHT / 2
  const close = across - BUTTON_WIDTH / 2
  pen.beginPath()
  pen.moveTo(close - 4.5, middle - 4.5); pen.lineTo(close + 4.5, middle + 4.5)
  pen.moveTo(close + 4.5, middle - 4.5); pen.lineTo(close - 4.5, middle + 4.5)
  pen.stroke()
  pen.strokeRect(close - BUTTON_WIDTH - 4.5, middle - 4.5, 9, 9)
  const room = across - 2 * BUTTON_WIDTH - 16
  if (room <= 0) return canvas
  pen.fillStyle = ink
  pen.font = 'bold 13px Cantarell, "DejaVu Sans", system-ui, sans-serif'
  pen.textBaseline = 'middle'
  pen.beginPath()
  pen.rect(8, 0, room, TITLE_HEIGHT)
  pen.clip()
  // Centred on the bar where the buttons leave room for that; else from the left, so the beginning is what is read.
  const centred = pen.measureText(title).width <= across - 4 * BUTTON_WIDTH
  pen.textAlign = centred ? 'center' : 'left'
  pen.fillText(title, centred ? across / 2 : 8, middle + 0.5)
  return canvas
}
