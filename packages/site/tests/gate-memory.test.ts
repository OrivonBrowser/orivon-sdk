import { describe, expect, it } from 'vitest'
import { CID, at, escaped, sharedCore } from './gate-harness.ts'
import type { MemoryEnv } from './gate-harness.ts'

const core = sharedCore()

class FakeStorage {
  readonly items = new Map<string, string>()
  getItem (key: string): string | null { return this.items.get(key) ?? null }
  setItem (key: string, value: string): void { this.items.set(key, value) }
}

class FakeHistory {
  replaced: unknown[] = []
  state: unknown
  private readonly refuses: boolean
  constructor (state: unknown = null, refuses = false) {
    this.state = state
    this.refuses = refuses
  }
  replaceState (state: unknown, title: string): void {
    if (this.refuses) throw new Error('SecurityError')
    expect(title).toBe('')
    this.replaced.push(state)
    this.state = state
  }
}

const blockedStorage = (): never => { throw new Error('SecurityError: the document is sandboxed') }

function memory (over: Partial<MemoryEnv> = {}): ReturnType<typeof core.createMemory> {
  return core.createMemory({ storage: () => new FakeStorage(), history: new FakeHistory(), mount: '', ...over })
}

describe('what a tab remembers', () => {
  it('is nothing before anything was written', () => {
    expect(memory().read()).toBeUndefined()
  })

  it('is what was written, in the tab\'s session storage', () => {
    const storage = new FakeStorage()
    const one = memory({ storage: () => storage })
    expect(one.write('continue')).toBe(true)
    expect(one.read()).toBe('continue')
    expect(memory({ storage: () => storage }).read()).toBe('continue')
    one.write('closed')
    expect(one.read()).toBe('closed')
  })

  it('keeps the sites of one origin apart by their mount', () => {
    const storage = new FakeStorage()
    const first = memory({ storage: () => storage, mount: '/ipfs/bafyone' })
    const second = memory({ storage: () => storage, mount: '/ipfs/bafytwo' })
    first.write('continue')
    expect(first.read()).toBe('continue')
    expect(second.read()).toBeUndefined()
    second.write('closed')
    expect(first.read()).toBe('continue')
    expect(second.read()).toBe('closed')
    expect(memory({ storage: () => storage }).read()).toBeUndefined()
    expect([...storage.items.keys()].every((key) => key.startsWith('orivon-gate:'))).toBe(true)
  })

  it('keeps one key for a gateway site, whether the address spells a letter of its name as an escape or not', () => {
    const storage = new FakeStorage()
    const plain = memory({ storage: () => storage, mount: core.mountOf(at(`https://ipfs.io/ipfs/${CID}/a`), {}) })
    const spelled = memory({ storage: () => storage, mount: core.mountOf(at(`https://ipfs.io/ipfs/${escaped(CID, [3])}/b`), {}) })
    spelled.write('continue')
    expect([...storage.items.keys()]).toEqual([`orivon-gate:state:/ipfs/${CID}`])
    expect(plain.read()).toBe('continue')
    const other = memory({ storage: () => storage, mount: core.mountOf(at('https://ipfs.io/ipfs/bafybeiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/'), {}) })
    expect(other.read()).toBeUndefined()
  })

  it('answers nothing for a value the gate never writes', () => {
    const storage = new FakeStorage()
    const one = memory({ storage: () => storage })
    one.write('continue')
    const key = [...storage.items.keys()][0] as string
    for (const value of ['', 'yes', 'CONTINUE', '{"a":1}']) {
      storage.items.set(key, value)
      expect(one.read(), value).toBeUndefined()
    }
  })
})

describe('where session storage throws', () => {
  it('keeps a marker in the history state, which a reload keeps, so Continue always has somewhere to go', () => {
    const history = new FakeHistory()
    const first = memory({ storage: blockedStorage, history })
    expect(first.read()).toBeUndefined()
    expect(first.write('continue')).toBe(true)
    expect(first.read()).toBe('continue')
    // A reload makes a new page over the same history entry.
    expect(memory({ storage: blockedStorage, history }).read()).toBe('continue')
    expect(history.replaced).toHaveLength(1)
  })

  it('keeps what the site already put in its history state', () => {
    const history = new FakeHistory({ idx: 4, key: 'abc', usr: { page: 2 } })
    const one = memory({ storage: blockedStorage, history })
    one.write('continue')
    expect(history.state).toMatchObject({ idx: 4, key: 'abc', usr: { page: 2 } })
    expect(one.read()).toBe('continue')
  })

  it('keeps the marker apart by mount, as the storage does', () => {
    const history = new FakeHistory()
    memory({ storage: blockedStorage, history, mount: '/ipfs/bafyone' }).write('continue')
    expect(memory({ storage: blockedStorage, history, mount: '/ipfs/bafytwo' }).read()).toBeUndefined()
    expect(memory({ storage: blockedStorage, history, mount: '/ipfs/bafyone' }).read()).toBe('continue')
  })

  it('does the same where the storage lets a read through and refuses the write', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') } }
    const history = new FakeHistory()
    const one = memory({ storage: () => storage, history })
    expect(one.write('continue')).toBe(true)
    expect(one.read()).toBe('continue')
  })

  it('leaves a history state it cannot add to as it is, and says nothing was remembered', () => {
    for (const state of ['route', 42, ['a'], new Date(0), new Map()]) {
      const history = new FakeHistory(state)
      const one = memory({ storage: blockedStorage, history })
      expect(one.write('continue'), String(state)).toBe(false)
      expect(history.replaced).toEqual([])
      expect(history.state).toBe(state)
      expect(one.read()).toBeUndefined()
    }
  })

  it('says nothing was remembered when the history refuses too, and then reads nothing', () => {
    const one = memory({ storage: blockedStorage, history: new FakeHistory(null, true) })
    expect(one.write('continue')).toBe(false)
    expect(one.read()).toBeUndefined()
  })

  it('says nothing was remembered when there is no history to hold a marker', () => {
    const one = memory({ storage: blockedStorage, history: undefined as never })
    expect(one.write('continue')).toBe(false)
    expect(one.read()).toBeUndefined()
  })

  it('reads the marker where the history state cannot be read', () => {
    const history = { get state (): unknown { throw new Error('SecurityError') }, replaceState: () => undefined }
    expect(memory({ storage: blockedStorage, history }).read()).toBeUndefined()
  })

  it('prefers the storage, and falls back to the marker only when the storage holds nothing', () => {
    const storage = new FakeStorage()
    const history = new FakeHistory()
    memory({ storage: blockedStorage, history }).write('closed')
    expect(memory({ storage: () => storage, history }).read()).toBe('closed')
    memory({ storage: () => storage, history }).write('continue')
    expect(memory({ storage: () => storage, history }).read()).toBe('continue')
  })
})
