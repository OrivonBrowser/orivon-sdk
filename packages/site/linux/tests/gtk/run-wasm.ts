// run-wasm.ts: runs a GTK program built with the C library on the program host, in Node, with the display server's Wayland
// half behind the served socket and no browser. The screen is composed from the pixels the program shows and written as PNG.
//   node run-wasm.mjs [--shot file.png] [--seconds n] [--dir folder] [--env K=V] [--trace] program.wasm [args]
// Only for tests: the server comes from src/display/wire and the program host from the shim's own test support.
import { readFileSync, writeFileSync } from 'node:fs'
import { Server, type Port } from '../../src/display/wire/index.js'
import type { Renderer, SurfaceState, WindowState } from '../../src/seams.js'
import { runProgram } from '@shim/wasix/tests/support/run-program.js'
import esbuild from 'esbuild-wasm'
import { encodePng } from './png.js'

const WIDTH = 1024
const HEIGHT = 768
const args = process.argv.slice(2)
const env: string[] = []
let shot: string | undefined
let seconds = 20
let dir: string | undefined
let trace = false
while (args[0]?.startsWith('--')) {
  const flag = args.shift()
  if (flag === '--shot') shot = args.shift()
  else if (flag === '--seconds') seconds = Number(args.shift())
  else if (flag === '--dir') dir = args.shift()
  else if (flag === '--env') env.push(args.shift() ?? '')
  else if (flag === '--trace') trace = true
}
const file = args[0]
if (file === undefined) throw new Error('usage: run-wasm [--shot png] [--seconds n] [--dir d] [--env K=V] program.wasm [args]')

interface Held { state: SurfaceState, pixels: Uint8Array | undefined, width: number, height: number, format: number }

class Screen implements Renderer {
  readonly surfaces = new Map<number, Held>()
  list: readonly WindowState[] = []
  onFrame: (time: number) => void = () => {}
  frames = 0
  first: number | undefined
  private due = false

  surface (state: SurfaceState, uploaded: () => void): void {
    const content = state.content
    let held = this.surfaces.get(state.id)
    held = { state, pixels: held?.pixels, width: held?.width ?? 0, height: held?.height ?? 0, format: held?.format ?? 0 }
    if (content?.kind === 'pixels') {
      const out = new Uint8Array(content.width * content.height * 4)
      for (const view of content.views()) {
        view.memory.grow(0)
        const memory = new Uint8Array(view.memory.buffer, view.address, view.length)
        for (let y = 0; y < content.height; y++) {
          const at = content.offset + y * content.stride - view.offset
          if (at >= 0 && at + content.width * 4 <= view.length) out.set(memory.subarray(at, at + content.width * 4), y * content.width * 4)
        }
      }
      Object.assign(held, { pixels: out, width: content.width, height: content.height, format: content.format })
      this.first ??= performance.now()
      this.frames++
    } else if (content === undefined) held.pixels = undefined
    this.surfaces.set(state.id, held)
    uploaded()
    this.schedule()
  }

  drop (surface: number): void { this.surfaces.delete(surface); this.schedule() }
  windows (back: readonly WindowState[]): void { this.list = back; this.schedule() }
  resize (): void { this.schedule() }
  hit (): undefined { return undefined }

  private schedule (): void {
    if (this.due) return
    this.due = true
    setTimeout(() => { this.due = false; this.onFrame(performance.now()) }, 16)
  }

  /** The windows over black, each surface with its subsurfaces; premultiplied ARGB, as Wayland gives it. */
  compose (): Uint8Array {
    const screen = new Uint8Array(WIDTH * HEIGHT * 4)
    for (let i = 3; i < screen.length; i += 4) screen[i] = 255
    const draw = (id: number, x: number, y: number): void => {
      const held = this.surfaces.get(id)
      if (held === undefined) return
      for (const below of held.state.below) draw(below.surface, x + below.x, y + below.y)
      const { pixels, width, height, format } = held
      if (pixels !== undefined) {
        for (let row = 0; row < height; row++) {
          const sy = y + row
          if (sy < 0 || sy >= HEIGHT) continue
          for (let col = 0; col < width; col++) {
            const sx = x + col
            if (sx < 0 || sx >= WIDTH) continue
            const from = (row * width + col) * 4
            const to = (sy * WIDTH + sx) * 4
            const keep = format === 1 ? 0 : 255 - (pixels[from + 3] ?? 255)
            for (let c = 0; c < 3; c++) screen[to + c] = Math.min(255, (pixels[from + 2 - c] ?? 0) + ((screen[to + c] ?? 0) * keep) / 255)
          }
        }
      }
      for (const above of held.state.above) draw(above.surface, x + above.x, y + above.y)
    }
    for (const window of this.list) {
      if (window.role === 'cursor' || window.role === 'drag') continue
      draw(window.surface, window.x - window.geometry.x, window.y - window.geometry.y)
    }
    return screen
  }
}

const started = performance.now()
const screen = new Screen()
const faults: string[] = []
const server = new Server({ renderer: screen, report: text => { faults.push(text); process.stderr.write(`display: ${text}\n`) } })
server.resize(WIDTH, HEIGHT, 1)
server.input({ type: 'keymap', text: 'xkb_keymap { xkb_keycodes { include "evdev+aliases(qwerty)" }; xkb_types { include "complete" }; xkb_compat { include "complete" }; xkb_symbols { include "pc+us+inet(evdev)" }; };' })
const channel = new MessageChannel()
server.connect(channel.port1 as unknown as Port, 1)

const finish = (why: string): void => {
  if (shot !== undefined) writeFileSync(shot, encodePng(screen.compose(), WIDTH, HEIGHT))
  const first = screen.first === undefined ? 'no frame' : `${Math.round(screen.first - started)} ms to the first frame`
  process.stderr.write(`run-wasm: ${why}; ${first}, ${screen.frames} frames, ${faults.length} faults\n`)
}
setTimeout(() => { finish('time is up'); process.exit(screen.first === undefined ? 1 : 0) }, seconds * 1000)

// The guest's script is built from the program host's own sources, which it finds beside itself.
const guest = await import(`${process.env['SHIM'] ?? ''}/src/shim/wasix/tests/support/guest-bundle.mjs`) as { buildGuest: (build: typeof esbuild) => Promise<string> }
const result = await runProgram(new Uint8Array(readFileSync(file)), {
  guestSource: await guest.buildGuest(esbuild),
  args: [file, ...args.slice(1)],
  env: ['XDG_RUNTIME_DIR=/run/user/1000', 'WAYLAND_DISPLAY=wayland-0', 'ORIVON_MEMFD_OWN=1', 'GDK_BACKEND=wayland', 'XDG_SESSION_TYPE=wayland', ...env],
  sockets: [{ path: '/run/user/1000/wayland-0', port: channel.port2 as unknown as MessagePort }],
  ...(dir === undefined ? {} : { dir }),
  stdout: async data => { process.stdout.write(data) },
  stderr: async data => { process.stderr.write(data) },
  ...(trace ? { trace: (line: string) => { process.stderr.write(`${Math.round(performance.now() - started)} ${line}\n`) } } : {})
})
finish(`the program ended (code ${result.code}, signal ${result.signal})`)
process.exit(result.code ?? 128 + (result.signal ?? 0))
