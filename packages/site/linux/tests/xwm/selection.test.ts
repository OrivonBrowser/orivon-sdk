// The clipboard of the X window manager: what an unfinished paste or a long list of kinds may cost.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Atoms } from '../../src/display/xwm/atoms.js'
import { Selections } from '../../src/display/xwm/selection.js'
import type { XwmShell } from '../../src/display/xwm/shell.js'
import type { Requests } from '../../src/display/xwm/x11/requests.js'

const atoms = { CLIPBOARD: 1, TARGETS: 2, TIMESTAMP: 3, UTF8_STRING: 4, TEXT: 5, ORIVON_SELECTION: 6, INCR: 7 } as unknown as Atoms
const OURS = 100

function event (type: number, words: Record<number, number>): [DataView, number] {
  const view = new DataView(new ArrayBuffer(32))
  for (const [at, word] of Object.entries(words)) view.setUint32(Number(at), word, true)
  return [view, type]
}

afterEach(() => { vi.useRealTimers() })

describe('a paste into an X program', () => {
  it('is forgotten when the program asks for no more of it', async () => {
    vi.useFakeTimers()
    const asked: number[] = []
    const x = { sendEvent: () => {}, attributes: () => {}, changeProperty: (window: number) => { asked.push(window) } } as unknown as Requests
    const shell = { clipboard: { offered: () => {}, outside: { types: ['text/plain'], read: async () => new Uint8Array(1 << 20) } } } as unknown as XwmShell
    const selections = new Selections(x, atoms, shell, OURS)
    const sending = (): unknown[] => Reflect.get(selections, 'sending') as unknown[]
    selections.event(...event(30, { 4: 1, 8: OURS, 12: 200, 16: atoms.CLIPBOARD, 20: atoms.UTF8_STRING, 24: 9 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(sending()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(4000)
    // It asks for the next part: the time starts again.
    const [deleted] = event(28, { 4: 200, 8: 9 })
    deleted.setUint8(16, 1)
    selections.event(deleted, 28)
    await vi.advanceTimersByTimeAsync(4000)
    expect(sending()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1500)
    expect(sending()).toHaveLength(0)
  })
})

describe('the clipboard the manager owns', () => {
  it('answers TIMESTAMP with the time it was acquired, and lists each kind once', async () => {
    const written: Array<readonly number[]> = []
    const x = {
      sendEvent: () => {}, setSelectionOwner: () => {},
      atom: async (name: string) => name === 'UTF8_STRING' ? atoms.UTF8_STRING : 50,
      changeProperty: (_w: number, _p: number, _t: number, _f: number, data: readonly number[]) => { written.push(data) },
    } as unknown as Requests
    const shell = { clipboard: { offered: () => {}, outside: { types: ['text/plain', 'UTF8_STRING'], read: async () => new Uint8Array(0) } } } as unknown as XwmShell
    const selections = new Selections(x, atoms, shell, OURS)
    selections.firstEvent = 90
    selections.outsideChanged()
    selections.event(...event(90, { 8: OURS, 12: atoms.CLIPBOARD, 16: 5000, 20: 4321 }))
    selections.event(...event(30, { 4: 1, 8: OURS, 12: 200, 16: atoms.CLIPBOARD, 20: atoms.TIMESTAMP, 24: 9 }))
    selections.event(...event(30, { 4: 1, 8: OURS, 12: 200, 16: atoms.CLIPBOARD, 20: atoms.TARGETS, 24: 9 }))
    await vi.waitFor(() => expect(written).toHaveLength(2))
    expect(written[0]).toEqual([4321])
    expect(written[1]).toHaveLength(new Set(written[1]).size)
  })
})

describe('an X program that lists thousands of kinds', () => {
  it('is asked for the names of the first 256', async () => {
    let names = 0
    const offered: string[][] = []
    const list = Uint32Array.from({ length: 5000 }, (_, i) => 1000 + i)
    let selections: Selections
    const x = {
      convertSelection: () => { queueMicrotask(() => { selections.event(...event(31, { 8: OURS, 20: 6 })) }) },
      property: async () => ({ type: 4, format: 32, data: new Uint8Array(list.buffer) }),
      atomName: async (atom: number) => { names++; return `x/${atom}` },
    } as unknown as Requests
    const shell = { clipboard: { offered: (types: string[]) => { offered.push(types) }, outside: undefined } } as unknown as XwmShell
    selections = new Selections(x, atoms, shell, OURS)
    selections.firstEvent = 90
    selections.event(...event(90, { 8: 55, 12: atoms.CLIPBOARD }))
    await vi.waitFor(() => expect(offered).toHaveLength(1))
    expect(names).toBe(256)
    expect(offered[0]).toHaveLength(256)
  })
})

describe('an X program that copies as STRING alone', () => {
  it('gives its Latin-1 letters as UTF-8', async () => {
    let target = 0
    let read: ((type: string) => Promise<Uint8Array>) | undefined
    let selections: Selections
    const x = {
      convertSelection: (_w: number, _s: number, asked: number) => { target = asked; queueMicrotask(() => { selections.event(...event(31, { 8: OURS, 20: 6 })) }) },
      property: async () => target === atoms.TARGETS
        ? { type: 4, format: 32, data: new Uint8Array(Uint32Array.from([31]).buffer) }
        : { type: 31, format: 8, data: Uint8Array.from([0x63, 0x61, 0x66, 0xe9]) },
      atomName: async () => 'STRING',
    } as unknown as Requests
    const shell = { clipboard: { offered: (_types: string[], give: (type: string) => Promise<Uint8Array>) => { read = give } } } as unknown as XwmShell
    selections = new Selections(x, atoms, shell, OURS)
    selections.firstEvent = 90
    selections.event(...event(90, { 8: 200, 12: atoms.CLIPBOARD }))
    await vi.waitFor(() => expect(read).toBeDefined())
    expect(new TextDecoder().decode(await read?.('text/plain'))).toBe('café')
  })
})

describe('an X program that pastes STRING', () => {
  it('is given Latin-1, not UTF-8', async () => {
    const written: Uint8Array[] = []
    const x = { sendEvent: () => {}, atom: async () => 50, changeProperty: (_w: number, _p: number, _t: number, _f: number, data: Uint8Array) => { written.push(data) } } as unknown as Requests
    const shell = { clipboard: { offered: () => {}, outside: { types: ['text/plain'], read: async () => new TextEncoder().encode('café') } } } as unknown as XwmShell
    const selections = new Selections(x, atoms, shell, OURS)
    selections.event(...event(30, { 4: 1, 8: OURS, 12: 200, 16: atoms.CLIPBOARD, 20: 31, 24: 9 }))
    await vi.waitFor(() => expect(written).toHaveLength(1))
    expect([...written[0] as Uint8Array]).toEqual([99, 97, 102, 233])
  })
})
