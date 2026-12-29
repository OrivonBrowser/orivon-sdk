// Which cards held a frame, kept for the page and for the next visit. A Worker has no localStorage, and each
// program's decoder is a Worker of its own: they share this through IndexedDB.

import { within } from './frame.ts'

export interface Kept {
  /** '' is the browser's default. */
  preference: GPUPowerPreference | ''
  /** What the adapter said of itself: another card behind the same preference is tried anew. */
  id: string
  discrete: boolean
}

export interface Keep {
  read: () => Promise<Kept[] | undefined>
  write: (cards: Kept[]) => Promise<void>
  forget: () => Promise<void>
}

const NAME = 'orivon-vk-cards'
const WAIT_MS = 1000

/** What is stored may be anything: only one or two well-formed cards are believed. */
export function believed (value: unknown): Kept[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return undefined
  const good = value.every((c: unknown) => {
    const card = c as Partial<Kept> | null
    return typeof card === 'object' && card !== null && (card.preference === '' || card.preference === 'low-power' || card.preference === 'high-performance') &&
      typeof card.id === 'string' && typeof card.discrete === 'boolean'
  })
  return good ? value as Kept[] : undefined
}

export function memoryKeep (): Keep {
  let kept: Kept[] | undefined
  return {
    read: async () => kept,
    write: async cards => { kept = cards },
    forget: async () => { kept = undefined },
  }
}

async function asked<T> (request: IDBRequest<T>): Promise<T> {
  return await new Promise((resolve, reject) => {
    request.onsuccess = () => { resolve(request.result) }
    request.onerror = () => { reject(request.error ?? new Error('IndexedDB refused')) }
  })
}

/** A browser that keeps nothing (a private window, a full disk) costs one probe a program and no more. */
export function storedKeep (factory: IDBFactory | undefined = globalThis.indexedDB): Keep {
  const memory = memoryKeep()
  if (factory === undefined) return memory
  const use = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const open = factory.open(NAME, 1)
    open.onupgradeneeded = () => { open.result.createObjectStore(NAME) }
    const db = await within(asked(open), 'IndexedDB', WAIT_MS)
    try {
      return await within(asked(work(db.transaction(NAME, mode).objectStore(NAME))), 'IndexedDB', WAIT_MS)
    } finally {
      db.close()
    }
  }
  return {
    async read () {
      try { return believed(await use('readonly', s => s.get('cards'))) } catch { return await memory.read() }
    },
    async write (cards) {
      await memory.write(cards)
      try { await use('readwrite', s => s.put(cards, 'cards')) } catch { /* kept in this Worker only */ }
    },
    async forget () {
      await memory.forget()
      try { await use('readwrite', s => s.delete('cards')) } catch { /* nothing was stored */ }
    },
  }
}
