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

  it('reads the marker where the storage holds nothing, and the choice made last where both hold one', () => {
    const storage = new FakeStorage()
    const history = new FakeHistory()
    memory({ storage: blockedStorage, history }).write('closed')
    expect(memory({ storage: () => storage, history }).read()).toBe('closed')
    memory({ storage: () => storage, history }).write('continue')
    expect(memory({ storage: () => storage, history }).read()).toBe('continue')
  })
})

describe('the choice that was just made is the choice that is read', () => {
  const OTHER = { continue: 'closed', closed: 'continue' } as const
  const refuse = (): never => { throw new Error('QuotaExceededError') }
  const KEY = 'orivon-gate:state:'

  /** The places a choice can go, and what each holds before it: a full storage may still hold an older value, which it answers and will not change. */
  const places: Array<[string, (older: string | undefined) => MemoryEnv, boolean]> = [
    ['a full storage that holds an older value, and a history that takes a marker', (older) => ({ storage: () => ({ getItem: () => older ?? null, setItem: refuse }), history: new FakeHistory(), mount: '' }), true],
    ['a full storage that holds nothing, and a history that takes a marker', () => ({ storage: () => ({ getItem: () => null, setItem: refuse }), history: new FakeHistory(), mount: '' }), true],
    ['a storage that ignores a write without a word, and a history that takes a marker', () => ({ storage: () => ({ getItem: () => null, setItem: () => undefined }), history: new FakeHistory(), mount: '' }), true],
    ['no storage, and a history that takes a marker', () => ({ storage: blockedStorage, history: new FakeHistory(), mount: '' }), true],
    ['a full storage that holds an older value, and a history that refuses', (older) => ({ storage: () => ({ getItem: () => older ?? null, setItem: refuse }), history: new FakeHistory(null, true), mount: '' }), false],
    ['a full storage that holds an older value, and a history state the gate cannot add to', (older) => ({ storage: () => ({ getItem: () => older ?? null, setItem: refuse }), history: new FakeHistory('route'), mount: '' }), false],
    ['a full storage that holds nothing, and a history that refuses', () => ({ storage: () => ({ getItem: () => null, setItem: refuse }), history: new FakeHistory(null, true), mount: '' }), false],
    ['no storage, and a history that refuses', () => ({ storage: blockedStorage, history: new FakeHistory(null, true), mount: '' }), false],
    ['no storage and no history', () => ({ storage: blockedStorage, history: undefined as never, mount: '' }), false]
  ]

  it.each(places.flatMap(([name, env, takes]) => (['continue', 'closed'] as const).map((value) => [name, value, env, takes] as const)))('is read back after a write, or the write says it was not kept: %s, %s', (_name, value, env, takes) => {
    const older = OTHER[value]
    const here = env(older)
    const one = core.createMemory(here)
    const before = one.read()
    const kept = one.write(value)
    expect(kept, 'the write says what a read answers').toBe(one.read() === value)
    expect(kept).toBe(takes)
    // A reload makes a new page over the same storage and the same history entry.
    expect(core.createMemory(here).read()).toBe(kept ? value : before)
  })

  it('lets a storage that works take the choice over a marker an earlier refused write left in the history entry', () => {
    const history = new FakeHistory()
    memory({ storage: blockedStorage, history }).write('continue')
    const storage = new FakeStorage()
    const two = memory({ storage: () => storage, history })
    expect(two.write('closed')).toBe(true)
    expect(two.read()).toBe('closed')
    expect(memory({ storage: () => storage, history }).read()).toBe('closed')
    expect(storage.items.get(KEY)).toBe('closed')
  })

  it('does not write a marker where the storage took the choice', () => {
    const history = new FakeHistory()
    const storage = new FakeStorage()
    expect(memory({ storage: () => storage, history }).write('continue')).toBe(true)
    expect(history.replaced).toEqual([])
  })

  it('says nothing was kept where a storage takes a write and then does not answer it, unless the history keeps it', () => {
    const lies = { getItem: blockedStorage, setItem: () => undefined }
    expect(memory({ storage: () => lies, history: new FakeHistory(null, true) }).write('continue')).toBe(false)
    expect(memory({ storage: () => lies, history: new FakeHistory() }).write('continue')).toBe(true)
  })
})
