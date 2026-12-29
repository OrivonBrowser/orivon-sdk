import { afterEach, describe, expect, it, vi } from 'vitest'
import { appOf } from '../../src/page/app.js'
import { clipboardOf, sourceOf } from '../../src/page/clipboard.js'
import { safeName, storeDropped } from '../../src/page/drop.js'
import { modifiersOf } from '../../src/page/input/modifiers.js'
import { wheelOf } from '../../src/page/input/pointer.js'
import { ended } from '../../src/page/status.js'
import { serveDisplay, type WorkerScope } from '../../src/page/worker.js'

const state = (...on: string[]): { getModifierState: (name: string) => boolean } => ({ getModifierState: (name) => on.includes(name) })

describe('the wheel', () => {
  it('tells notches from a touchpad\'s pixels', () => {
    expect(wheelOf({ deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120, wheelDeltaX: 0 })).toEqual({ dx: -0, dy: 1, steps: true })
    expect(wheelOf({ deltaX: 0, deltaY: 4, deltaMode: 0, wheelDeltaY: -12, wheelDeltaX: 0 })).toEqual({ dx: 0, dy: 4, steps: false })
    expect(wheelOf({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toEqual({ dx: 0, dy: 1, steps: true })
  })
})

describe('the modifiers', () => {
  it('takes AltGr for itself where the system calls it Control and Alt', () => {
    expect(modifiersOf(state('AltGraph', 'Control', 'Alt', 'CapsLock')).depressed).toBe(128)
    expect(modifiersOf(state('AltGraph', 'CapsLock')).locked).toBe(2)
    expect(modifiersOf(state('Control', 'Shift', 'Meta', 'NumLock'))).toEqual({ depressed: 69, latched: 0, locked: 16, group: 0 })
  })
})

describe('names', () => {
  it('keeps a dropped file inside the folder, one name each', () => {
    expect(safeName('../../etc/passwd', new Set())).toBe('__.._etc_passwd')
    expect(safeName('..', new Set())).toBe('_')
    expect(safeName('a.txt', new Set(['a.txt', 'a (2).txt']))).toBe('a (3).txt')
  })
  it('finds the program\'s name for a kind of copy', () => {
    expect(sourceOf('text/plain', ['UTF8_STRING', 'text/plain;charset=utf-8'])).toBe('text/plain;charset=utf-8')
    expect(sourceOf('image/png', ['text/plain'])).toBeUndefined()
  })
  it('says how a program ended', () => {
    expect(ended('a', null, 'SIGSEGV')).toBe('a was ended by SIGSEGV')
  })
})

describe('the program app.json names', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const named = async (program: unknown): Promise<string> => {
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('fetch', async () => Response.json({ program, sha256: '', args: [], env: {}, files: [] }))
    return (await appOf()).program
  }
  it('is one of the site itself', async () => {
    expect(await named('/orivon-linux/app.wasm')).toBe('/orivon-linux/app.wasm')
    for (const other of ['//elsewhere.example/app.wasm', 'https://elsewhere.example/app.wasm', 'app.wasm', '/orivon-linux/app.wasm?x', '/bin/sh', undefined]) await expect(named(other), String(other)).rejects.toThrow('names no program of this site')
  })
})

describe('a dropped file', () => {
  it('is never written over one of an earlier visit', async () => {
    const held = new Map([['/orivon/app/drop/2026-03-05/a.txt', 'worked on']])
    const store = async (path: string, bytes: Uint8Array): Promise<void> => {
      if (held.has(path)) throw Object.assign(new Error('it exists'), { code: 'EEXIST' })
      held.set(path, new TextDecoder().decode(bytes))
    }
    const day = new Date(2026, 2, 5, 23, 59)
    expect(await storeDropped([new File(['new'], 'a.txt')], store, new Set(), day)).toEqual(['file:///orivon/app/drop/2026-03-05/a%20(2).txt'])
    expect(held.get('/orivon/app/drop/2026-03-05/a.txt')).toBe('worked on')
  })
  it('goes into a folder named by the day, so that old ones can be found', async () => {
    const paths: string[] = []
    await storeDropped([new File(['x'], 'b.txt')], async (path) => { paths.push(path) }, new Set(), new Date(2027, 0, 9))
    expect(paths).toEqual(['/orivon/app/drop/2027-01-09/b.txt'])
  })
})

describe('a copy the browser refused', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('is written at the next press, but not after the person was elsewhere', async () => {
    const written: unknown[] = []
    let allowed = false
    vi.stubGlobal('ClipboardItem', class {})
    vi.stubGlobal('navigator', { clipboard: { write: async (items: unknown) => { if (!allowed) throw new Error('refused'); written.push(items) } } })
    const clipboard = clipboardOf({ read: async () => new TextEncoder().encode('old'), outside: () => {}, warn: () => {} })
    const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
    clipboard.offered(['text/plain'])
    await turn()
    clipboard.away()
    allowed = true
    clipboard.gesture()
    await turn()
    expect(written).toHaveLength(0)
    allowed = false
    clipboard.offered(['text/plain'])
    await turn()
    allowed = true
    clipboard.gesture()
    await turn()
    expect(written).toHaveLength(1)
  })
})

describe('the Worker', () => {
  it('keeps what came before the server was made, in order, and says what could not start', async () => {
    const said: unknown[] = []
    const calls: unknown[] = []
    const scope: WorkerScope = { onmessage: null, postMessage: (message) => { said.push(message) }, close: () => {} }
    serveDisplay(scope, async () => ({
      connect: () => {}, ended: () => {}, fullscreen: () => {}, drop: () => {}, close: () => {}, resize: () => {},
      visible: (on) => { calls.push(on) }, input: (event) => { calls.push(event.type) }
    }))
    const send = (data: unknown): void => { scope.onmessage?.({ data } as MessageEvent) }
    send({ type: 'start', canvas: {}, size: {}, visible: true })
    send({ type: 'input', event: { type: 'focus', on: true } })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(calls).toEqual([true, 'focus'])

    const bad: WorkerScope = { onmessage: null, postMessage: (message) => { said.push(message) }, close: () => {} }
    serveDisplay(bad, () => { throw new Error('no WebGL2') })
    bad.onmessage?.({ data: { type: 'start' } } as MessageEvent)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(said).toEqual([{ type: 'error', message: 'no WebGL2' }])
  })
})
