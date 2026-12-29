// prepare-wasm.mjs <module.wasm>...: makes a built program lighter for a tab, in place.
// - The .debug_* sections go: a browser reads none, and they can be more than half of a program (8 of Xwayland's 13 MB).
// - In a build with fork, the export that asks for shared memory from the start goes too. The host then gives it at the
//   first shared mapping, so a program that never makes one is not rewritten for it: Xwayland is 2.6 times as large when
//   it is, and its first window 2 seconds later. A build without fork cannot switch later, and keeps the export.
import { readFileSync, writeFileSync } from 'node:fs'

const FROM_THE_START = '__orivon_shared'

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file)
  if (bytes.length < 8 || bytes.readUInt32LE(0) !== 0x6d736100) continue
  const later = WebAssembly.Module.exports(new WebAssembly.Module(bytes)).some((one) => one.name === 'asyncify_start_unwind')
  let at = 8
  const leb = () => {
    let value = 0, shift = 0, byte = 0
    do { byte = bytes[at++] ?? 0; value += (byte & 0x7f) * 2 ** shift; shift += 7 } while (byte >= 0x80)
    return value
  }
  const unsigned = (value) => {
    const out = []
    do { const byte = value % 128; value = Math.floor(value / 128); out.push(value > 0 ? byte | 0x80 : byte) } while (value > 0)
    return Buffer.from(out)
  }
  const exportsWithout = () => {
    const entries = []
    for (let count = leb(); count > 0; count--) {
      const from = at
      const length = leb()
      const name = bytes.toString('latin1', at, at + length)
      at += length + 1
      leb()
      if (name !== FROM_THE_START) entries.push(bytes.subarray(from, at))
    }
    const body = Buffer.concat([unsigned(entries.length), ...entries])
    return Buffer.concat([Buffer.from([7]), unsigned(body.length), body])
  }
  const kept = [bytes.subarray(0, 8)]
  while (at < bytes.length) {
    const start = at
    const id = bytes[at++]
    const size = leb()
    const body = at
    if (id === 7 && later) kept.push(exportsWithout())
    else {
      const name = id === 0 ? (() => { const length = leb(); return bytes.toString('latin1', at, at + length) })() : ''
      if (!name.startsWith('.debug_')) kept.push(bytes.subarray(start, body + size))
    }
    at = body + size
  }
  writeFileSync(file, Buffer.concat(kept))
}
