// The files a fitted page names, kept in memory under a cap on their count and on their bytes.
import { describe, expect, it } from 'vitest'
import { createFileStore } from '../src/dev/proxy-store.ts'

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
