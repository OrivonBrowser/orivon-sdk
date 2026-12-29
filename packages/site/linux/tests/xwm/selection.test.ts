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
