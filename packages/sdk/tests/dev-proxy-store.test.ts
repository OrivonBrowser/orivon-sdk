// The files a fitted page names, kept in memory under a cap on their count and on their bytes.
import { describe, expect, it } from 'vitest'
import { createFileStore, createStores } from '../src/dev/proxy-store.ts'

const file = (path: string, text = 'x'): { path: string, text: string } => ({ path, text })

describe('the store of a fitted page\'s files', () => {
  it('answers a path by its text and knows no other', () => {
    const store = createFileStore({ files: 10, bytes: 100 })
    store.keep([file('a.js', 'one'), file('docs/b.js', 'two')])
    expect(store.get('a.js')?.toString()).toBe('one')
    expect(store.get('docs/b.js')?.toString()).toBe('two')
    expect(store.get('c.js')).toBeUndefined()
  })

  it('drops the oldest paths first when the count passes the cap, and refreshes a path each time a page names it', () => {
    const store = createFileStore({ files: 3, bytes: 1000 })
    store.keep([file('a.js')])
    store.keep([file('b.js')])
    store.keep([file('c.js')])
    store.keep([file('a.js')])
    store.keep([file('d.js')])
    expect([store.get('a.js'), store.get('b.js'), store.get('c.js'), store.get('d.js')].map((found) => found !== undefined)).toEqual([true, false, true, true])
  })

  it('drops the oldest paths first when the bytes pass the cap, counting a path\'s bytes once however often it is named', () => {
    const store = createFileStore({ files: 100, bytes: 10 })
    store.keep([file('a.js', '1234')])
    store.keep([file('b.js', '1234')])
    store.keep([file('a.js', '1234')])
    expect(store.size()).toEqual({ files: 2, bytes: 8 })
    store.keep([file('c.js', '1234')])
    expect([store.get('a.js'), store.get('b.js'), store.get('c.js')].map((found) => found !== undefined)).toEqual([true, false, true])
  })

  it('never drops a file of the page it was just given, though the page alone is over the cap', () => {
    const store = createFileStore({ files: 2, bytes: 5 })
    store.keep([file('old.js', 'old')])
    store.keep([file('a.js', '123'), file('b.js', '456'), file('c.js', '789')])
    expect(store.get('old.js')).toBeUndefined()
    expect(['a.js', 'b.js', 'c.js'].map((path) => store.get(path)?.toString())).toEqual(['123', '456', '789'])
    store.keep([file('d.js', '0')])
    expect(['a.js', 'b.js', 'c.js', 'd.js'].map((path) => store.get(path) !== undefined)).toEqual([false, false, true, true])
  })

  it('keeps the new text when a path is named with other text', () => {
    const store = createFileStore({ files: 3, bytes: 100 })
    store.keep([file('a.js', 'first')])
    store.keep([file('a.js', 'second')])
    expect(store.get('a.js')?.toString()).toBe('second')
    expect(store.size()).toEqual({ files: 1, bytes: 6 })
  })
})

describe('the stores of a proxy: the pages the developer opened, and the pages another site\'s page opened', () => {
  const small = { own: { files: 4, bytes: 1000 }, another: { files: 2, bytes: 1000 } }

  it('answers a file of either, the developer\'s first', () => {
    const stores = createStores(small)
    stores.keep([file('a.js', 'mine')], 'own')
    stores.keep([file('a.js', 'theirs'), file('b.js', 'theirs')], 'another')
    expect([stores.get('a.js')?.toString(), stores.get('b.js')?.toString(), stores.get('c.js')]).toEqual(['mine', 'theirs', undefined])
  })

  it('keeps what another site\'s page loaded apart: however many pages it loads, every file of the developer\'s stays', () => {
    const stores = createStores(small)
    stores.keep([file('own-1.js'), file('own-2.js'), file('own-3.js')], 'own')
    for (let at = 0; at < 600; at += 1) stores.keep([file(`other-${String(at)}.js`)], 'another')
    expect(['own-1.js', 'own-2.js', 'own-3.js'].map((path) => stores.get(path) !== undefined)).toEqual([true, true, true])
  })

  it('holds the files of another site\'s page under a bound of its own: the newest are answered, the oldest are gone', () => {
    const stores = createStores(small)
    for (let at = 0; at < 5; at += 1) stores.keep([file(`other-${String(at)}.js`)], 'another')
    expect([0, 1, 2, 3, 4].map((at) => stores.get(`other-${String(at)}.js`) !== undefined)).toEqual([false, false, false, true, true])
  })

  it('still drops the developer\'s oldest files past the developer\'s own bound', () => {
    const stores = createStores(small)
    for (let at = 0; at < 6; at += 1) stores.keep([file(`own-${String(at)}.js`)], 'own')
    expect([0, 1, 2, 3, 4, 5].map((at) => stores.get(`own-${String(at)}.js`) !== undefined)).toEqual([false, false, true, true, true, true])
  })
})
