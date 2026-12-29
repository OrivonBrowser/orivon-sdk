// What `record` gives the page it opens: a site's own files, empty and kept in memory. A plain Chromium has no
// `window.orivon`, and a program is not started without one.

/** Runs in the page, before any script of its own, so it stands on nothing outside itself. */
export function ownFiles () {
  const files = new Map([['', undefined]])
  const plain = (path) => path.split('/').filter((part) => part !== '' && part !== '.').join('/')
  const CODES = { ENOENT: 'notFound', EEXIST: 'exists' }
  const fail = (platformCode) => { throw Object.assign(new Error(platformCode), { code: CODES[platformCode] ?? 'internal', platformCode }) }
  const at = (path) => files.has(plain(path)) ? files.get(plain(path)) : fail('ENOENT')
  const above = (path) => { const folder = plain(path).split('/').slice(0, -1).join('/'); if (!files.has(folder)) fail('ENOENT') }
  const stat = (file) => ({ size: file === undefined ? 0 : file.bytes.length, isFile: file !== undefined, isDirectory: file === undefined, mtimeMs: file === undefined ? 0 : file.time })
  const put = (file, position, data) => {
    if (position + data.length > file.bytes.length) { const grown = new Uint8Array(position + data.length); grown.set(file.bytes); file.bytes = grown }
    file.bytes.set(data, position)
    file.time = Date.now()
    return data.length
  }
  const make = (path) => { above(path); const file = { bytes: new Uint8Array(0), time: Date.now() }; files.set(plain(path), file); return file }
  const inside = (path) => [...files.keys()].filter((name) => name !== '' && name.split('/').slice(0, -1).join('/') === plain(path))
  // With an `id` and a `close` the program host takes it for a handle and keeps it in the page.
  let opened = 0
  const handle = (file) => ({
    id: `record-${++opened}`,
    closed: new Promise(() => {}),
    read: async ({ position, length }) => file.bytes.slice(position, position + length),
    write: async ({ position, data }) => put(file, position, data),
    stat: async () => stat(file),
    truncate: async (length) => { const cut = new Uint8Array(length); cut.set(file.bytes.subarray(0, length)); file.bytes = cut },
    sync: async () => {},
    close: async () => {}
  })
  const fs = {
    readFile: async (path) => (at(path) ?? fail('EISDIR')).bytes.slice(),
    readFileSync: (path) => (at(path) ?? fail('EISDIR')).bytes.slice(),
    writeFile: async (path, data) => { const file = make(path); put(file, 0, data) },
    open: async (path, flags) => {
      const there = files.has(plain(path))
      if (there && files.get(plain(path)) === undefined) fail('EISDIR')
      if (there && flags.includes('x')) fail('EEXIST')
      if (!there && flags.startsWith('r')) fail('ENOENT')
      return handle(!there || flags.startsWith('w') ? make(path) : at(path))
    },
    mkdir: async (path, options) => {
      if (files.has(plain(path))) { if (options?.recursive !== true) fail('EEXIST'); return }
      if (options?.recursive !== true) above(path)
      plain(path).split('/').reduce((folder, part) => { const next = folder === '' ? part : `${folder}/${part}`; if (!files.has(next)) files.set(next, undefined); return next }, '')
    },
    readdir: async (path, options) => { if (at(path) !== undefined) fail('ENOTDIR'); return inside(path).map((name) => { const last = name.split('/').at(-1); return options?.kinds === true ? { name: last, isFile: files.get(name) !== undefined, isDirectory: files.get(name) === undefined } : last }) },
    stat: async (path) => stat(at(path)),
    rm: async (path) => { at(path); for (const name of [...files.keys()]) if (name === plain(path) || name.startsWith(`${plain(path)}/`)) files.delete(name) },
    rmdir: async (path) => { at(path); if (inside(path).length > 0) fail('ENOTEMPTY'); files.delete(plain(path)) },
    rename: async (from, to) => { at(from); above(to); for (const [name, file] of [...files]) if (name === plain(from) || name.startsWith(`${plain(from)}/`)) { files.delete(name); files.set(plain(to) + name.slice(plain(from).length), file) } },
    utimes: async () => {},
    chmod: async () => {}
  }
  globalThis.orivon = { version: 0, fs }
}
