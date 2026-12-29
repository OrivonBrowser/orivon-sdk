// Runs a test program with no host: what it prints is collected, and everything else answers "done".
import { signatures } from './signatures.mjs'

onmessage = async ({ data: { module, bytes, memory, args } }) => {
  const types = signatures(new Uint8Array(bytes))
  let out = '', sent = performance.now()
  const say = text => { out += text; if (performance.now() - sent > 1000) { postMessage({ part: out }); out = ''; sent = performance.now() } }
  const stubs = {}
  for (const { module: m, name, kind } of WebAssembly.Module.imports(module)) if (kind === 'function') (stubs[m] ??= {})[name] = () => 0
  const view = () => new DataView(memory.buffer)
  stubs.wasi_snapshot_preview1.fd_write = (fd, iovs, count, written) => {
    let total = 0
    for (let i = 0; i < count; i++) {
      const at = view().getUint32(iovs + i * 8, true), length = view().getUint32(iovs + i * 8 + 4, true)
      if (fd === 1 || fd === 2 || (fd >= 9 && args.includes('--echo-files'))) say(new TextDecoder().decode(new Uint8Array(memory.buffer, at, length).slice()))
      total += length
    }
    view().setUint32(written, total, true)
    return 0
  }
  // One folder, "/": a file that the harness serves (FILES=<folder>) can be read; anything else opens empty, and what is
  // written to it is dropped, which is enough for a test's log.
  const wasi = stubs.wasi_snapshot_preview1, argv = ['program', ...(args ?? []).filter(a => a !== '--echo-files')].map(a => new TextEncoder().encode(`${a}\0`))
  wasi.args_sizes_get = (count, size) => { view().setUint32(count, argv.length, true); view().setUint32(size, argv.reduce((n, a) => n + a.length, 0), true); return 0 }
  wasi.environ_sizes_get = (count, size) => { view().setUint32(count, 0, true); view().setUint32(size, 0, true); return 0 }
  wasi.args_get = (pointers, at) => { for (const a of argv) { view().setUint32(pointers, at, true); new Uint8Array(memory.buffer).set(a, at); pointers += 4; at += a.length } return 0 }
  if (stubs.wasix_32v1?.proc_signals_sizes_get) stubs.wasix_32v1.proc_signals_sizes_get = count => { view().setUint32(count, 0, true); return 0 }
  wasi.fd_prestat_get = (fd, at) => { if (fd !== 3) return 8; view().setUint32(at, 0, true); view().setUint32(at + 4, 1, true); return 0 }
  wasi.fd_prestat_dir_name = (fd, at) => { new Uint8Array(memory.buffer)[at] = 47; return 0 }
  const open = new Map(), known = new Map()
  let descriptors = 9
  const load = (at, length) => {
    const path = new TextDecoder().decode(new Uint8Array(memory.buffer, at, length).slice()).replace(/^[./]+/, '')
    if (!known.has(path)) {
      const request = new XMLHttpRequest()
      request.open('GET', `/file/${path}`, false); request.responseType = 'arraybuffer'; request.send()
      known.set(path, request.status === 200 ? new Uint8Array(request.response) : undefined)
    }
    return known.get(path)
  }
  const stat = (at, data) => { new Uint8Array(memory.buffer, at, 64).fill(0); view().setUint8(at + 16, 4); view().setBigUint64(at + 32, BigInt(data.length), true); return 0 }
  wasi.path_open = (...a) => {
    const fd = descriptors++
    open.set(fd, { data: (a[4] & 1) === 0 ? load(a[2], a[3]) : undefined, at: 0 })
    view().setUint32(a[a.length - 1], fd, true)
    return 0
  }
  if (stubs.wasix_32v1?.path_open2) stubs.wasix_32v1.path_open2 = wasi.path_open
  wasi.path_filestat_get = (dir, flags, path, length, at) => { const data = load(path, length); return data ? stat(at, data) : 44 }
  wasi.fd_filestat_get = (fd, at) => stat(at, open.get(fd)?.data ?? new Uint8Array(0))
  wasi.fd_seek = (fd, offset, whence, at) => {
    const file = open.get(fd)
    if (!file) return 0
    file.at = Number(offset) + (whence === 0 ? 0 : whence === 1 ? file.at : file.data?.length ?? 0)
    view().setBigUint64(at, BigInt(file.at), true)
    return 0
  }
  wasi.fd_read = (fd, iovs, count, read) => {
    const file = open.get(fd)
    let total = 0
    for (let i = 0; i < count && file?.data; i++) {
      const at = view().getUint32(iovs + i * 8, true), length = view().getUint32(iovs + i * 8 + 4, true)
      const part = file.data.subarray(file.at, file.at + length)
      new Uint8Array(memory.buffer).set(part, at); file.at += part.length; total += part.length
    }
    view().setUint32(read, total, true)
    return 0
  }
  wasi.clock_time_get = (id, precision, at) => { view().setBigUint64(at, BigInt(Math.round(performance.now() * 1e6)), true); return 0 }
  class Exit extends Error { constructor (code) { super('exit'); this.code = code } }
  stubs.wasi_snapshot_preview1.proc_exit = code => { throw new Exit(code) }
  if (stubs.wasix_32v1?.proc_exit2) stubs.wasix_32v1.proc_exit2 = code => { throw new Exit(code) }
  if (stubs.orivon_32v1?.syscall) stubs.orivon_32v1.syscall = () => -38n
  let table
  const SIZE = [4, 8, 4, 8], get = ['getInt32', 'getBigInt64', 'getFloat32', 'getFloat64'], set = ['setInt32', 'setBigInt64', 'setFloat32', 'setFloat64']
  if (stubs.wasix_32v1?.reflect_signature) stubs.wasix_32v1.reflect_signature = (slot, params, paramRoom, results, resultRoom, info) => {
    const type = types.get(slot)
    view().setUint8(info, 1); view().setUint16(info + 2, type?.params.length ?? 0, true); view().setUint16(info + 4, type?.results.length ?? 0, true)
    if (!type) return 28
    if (type.params.length > (paramRoom & 0xffff) || type.results.length > (resultRoom & 0xffff)) return 61
    new Uint8Array(memory.buffer).set(type.params, params); new Uint8Array(memory.buffer).set(type.results, results)
    return 0
  }
  if (stubs.wasix_32v1?.call_dynamic) stubs.wasix_32v1.call_dynamic = (slot, values, valuesLength, results, resultsLength) => {
    const type = types.get(slot)
    if (!type) return 28
    let read = 0
    const args = type.params.map(kind => { const v = read + SIZE[kind] <= valuesLength ? view()[get[kind]](values + read, true) : (kind === 1 ? 0n : 0); read += SIZE[kind]; return v })
    const out = table.get(slot)(...args)
    let written = 0
    for (const [i, kind] of type.results.entries()) { if (written + SIZE[kind] <= resultsLength) view()[set[kind]](results + written, type.results.length > 1 ? out[i] : out, true); written += SIZE[kind] }
    return 0
  }
  stubs.orivon_test = { ring: (address, bytes) => { postMessage({ ring: { memory, address, bytes } }) } }
  const instance = await WebAssembly.instantiate(module, { ...stubs, env: { memory } })
  table = instance.exports.__indirect_function_table
  try {
    instance.exports._start()
    postMessage({ exit: 0, out })
  } catch (error) {
    postMessage({ exit: error instanceof Exit ? error.code : String(error.stack ?? error), out })
  }
}
