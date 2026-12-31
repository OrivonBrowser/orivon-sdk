import { afterEach, describe, expect, it, vi } from 'vitest'
import { appOf } from '../../src/page/app.js'
import { clipboardOf, sourceOf } from '../../src/page/clipboard.js'
import { droppedUris, safeName, storeDropped } from '../../src/page/drop.js'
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

describe('several things dropped at once', () => {
  it('gives the files though a folder among them cannot be given, and says so', async () => {
    const drop = { text: {}, files: [new File(['a'], 'a'), new File([], 'folder')], handles: [Promise.resolve({ name: 'a' }), Promise.resolve({ name: 'folder' })] }
    const own = async (handle: object): Promise<string> => {
      if ((handle as { name: string }).name === 'folder') throw new Error('no folder')
      return '/orivon/picked/1/a'
    }
    const refused: unknown[] = []
    expect(await droppedUris(drop, own, async () => [], (error) => { refused.push(error) })).toEqual(['file:///orivon/picked/1/a'])
    expect(refused).toHaveLength(1)
    await expect(droppedUris({ ...drop, files: drop.files.slice(1), handles: drop.handles.slice(1) }, own, async () => [])).rejects.toThrow('no folder')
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

describe('a copy not yet on the browser\'s clipboard', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  const paste = (text: string): ClipboardEvent =>
    ({ preventDefault: () => {}, clipboardData: { getData: (type: string) => type === 'text/plain' ? text : '', files: [] } }) as unknown as ClipboardEvent
  const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
  class Item {
    readonly parts: Record<string, Promise<Blob>>
    constructor (parts: Record<string, Promise<Blob>>) { this.parts = parts }
  }

  it('is not replaced by what was there before, and a slower copy never lands over a newer one', async () => {
    vi.stubGlobal('ClipboardItem', Item)
    const written: string[] = []
    let refused = true
    vi.stubGlobal('navigator', { clipboard: { write: async ([item]: Item[]) => {
      if (refused) throw new Error('refused')
      written.push(await (await (item as Item).parts['text/plain'] as Blob).text())
    } } })
    const outside: unknown[] = []
    let slow = (_: Uint8Array): void => {}
    let held = false
    const read = async (): Promise<Uint8Array> => held ? await new Promise((resolve) => { slow = resolve }) : new TextEncoder().encode('new')
    const clipboard = clipboardOf({ read, outside: (items) => { outside.push(items) }, warn: () => {} })
    clipboard.offered(['text/plain'])
    await turn()
    await clipboard.paste(paste('stale'))
    expect(outside).toEqual([])
    refused = false
    held = true
    clipboard.offered(['text/plain'])
    const first = slow
    held = false
    clipboard.offered(['text/plain'])
    await turn()
    first(new TextEncoder().encode('old'))
    await turn()
    expect(written).toEqual(['new'])
    clipboard.away()
    await clipboard.paste(paste('from elsewhere'))
    expect(outside).toHaveLength(1)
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

  it('ends where the page is closed before the display was started', () => {
    let closed = 0
    const scope: WorkerScope = { onmessage: null, postMessage: () => {}, close: () => { closed++ } }
    serveDisplay(scope, () => { throw new Error('not asked') })
    scope.onmessage?.({ data: { type: 'close' } } as MessageEvent)
    expect(closed).toBe(1)
  })
})

describe('a long name among copies', () => {
  it('is cut between characters, to the 255 bytes a file name may have', () => {
    for (const name of [`a${'\u{1F600}'.repeat(101)}.txt`, `${'\u{6F22}'.repeat(120)}.txt`]) {
      const safe = safeName(name, new Set())
      expect(() => encodeURIComponent(safe)).not.toThrow()
      expect(new TextEncoder().encode(safe).length).toBeLessThanOrEqual(255)
      expect(safe.endsWith('.txt')).toBe(true)
    }
  })
})

describe('many files the person still holds', () => {
  it('are all given, since none is copied; copies are bounded', async () => {
    const files = Array.from({ length: 150 }, (_, n) => new File(['x'], `${n}.jpg`))
    const drop = { text: {}, files, handles: files.map((file) => Promise.resolve({ name: file.name })) }
    expect(await droppedUris(drop, async (handle) => `/orivon/picked/1/${(handle as File).name}`, async () => [])).toHaveLength(150)
    await expect(droppedUris({ ...drop, handles: files.map(async () => null) }, undefined, async (rest) => await storeDropped(rest, async () => {}, new Set()))).rejects.toThrow('at most 100 files')
  })
})
