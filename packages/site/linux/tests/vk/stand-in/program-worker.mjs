// Runs one wasm program: enough of WASI for a program that prints, and the stand-in's way to the display.
// What it does not have answers ENOSYS.

function memoryLimits (bytes) {
  let at = 8
  const uint = () => { let v = 0, s = 0, b; do { b = bytes[at++]; v += (b & 127) * 2 ** s; s += 7 } while (b & 128); return v }
  const name = () => { const n = uint(); at += n }
  while (at < bytes.length) {
    const id = bytes[at++]
    const size = uint()
    const next = at + size
    if (id === 2) {
      for (let i = 0, n = uint(); i < n; i++) {
        name(); name()
        const kind = bytes[at++]
        if (kind === 0) uint()
        else if (kind === 1) { at++; const flags = uint(); uint(); if (flags & 1) uint() }
        else if (kind === 3) at += 2
        else if (kind === 4) { at++; uint() }
        else if (kind === 2) { const flags = uint(); const initial = uint(); return { initial, maximum: flags & 1 ? uint() : 65536, shared: (flags & 2) !== 0 } }
      }
    }
    at = next
  }
  throw new Error('no memory import')
}

onmessage = async ({ data: { wasm, args, port } }) => {
  const memory = new WebAssembly.Memory(memoryLimits(wasm))
  const view = () => new DataView(memory.buffer)
  const argv = ['program', ...args].map(a => new TextEncoder().encode(a + '\0'))
  class Exit { constructor (code) { this.code = code } }
  const wasi = {
    args_sizes_get: (count, size) => { view().setUint32(count, argv.length, true); view().setUint32(size, argv.reduce((n, a) => n + a.length, 0), true); return 0 },
    args_get: (ptrs, buf) => { for (const a of argv) { view().setUint32(ptrs, buf, true); new Uint8Array(memory.buffer).set(a, buf); ptrs += 4; buf += a.length } return 0 },
    clock_time_get: (id, precision, at) => { view().setBigUint64(at, BigInt(Math.round((id === 0 ? Date.now() : performance.now()) * 1e6)), true); return 0 },
    fd_write: (fd, iovs, n, written) => {
      let total = 0
      for (let i = 0; i < n; i++) {
        const at = view().getUint32(iovs + i * 8, true)
        const length = view().getUint32(iovs + i * 8 + 4, true)
        postMessage({ fd, bytes: new Uint8Array(memory.buffer, at, length).slice() })
        total += length
      }
      view().setUint32(written, total, true)
      return 0
    },
    fd_fdstat_get: (fd, at) => { new Uint8Array(memory.buffer, at, 24).fill(0); return 0 },
    fd_close: () => 0,
    proc_exit: code => { throw new Exit(code) },
    proc_exit2: code => { throw new Exit(code) },
    sched_yield: () => 0,
    syscall: () => -38n,
    thread_id: at => { view().setUint32(at, 1, true); return 0 },
    proc_signals_sizes_get: at => { view().setUint32(at, 0, true); return 0 },
    proc_signals_get: () => 0,
    callback_signal: () => 0,
  }
  const module = await WebAssembly.compile(wasm)
  const imports = {}
  for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
    imports[from] ??= {}
    if (kind === 'memory') imports[from][name] = memory
    else if (name === 'orivon_test_gpu') imports[from][name] = address => { port.postMessage({ memory, address }) }
    else imports[from][name] = wasi[name] ?? (() => 52)
  }
  try {
    const instance = await WebAssembly.instantiate(module, imports)
    instance.exports._start()
    postMessage({ exit: 0 })
  } catch (e) {
    postMessage(e instanceof Exit ? { exit: e.code } : { exit: -1, error: String(e && e.stack || e) })
  }
}
