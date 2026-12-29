// The programs of built-before/: built with the graphics libraries from before these had versions, and kept as built
// (opens.c with libEGL, devices.c with libvulkan).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

export function kept (name) {
  const built = JSON.parse(readFileSync(fileURLToPath(new URL(`built-before/${name}.generated.json`, import.meta.url)), 'utf8'))
  return inflateRawSync(Buffer.from(built.unversioned, 'base64'))
}

/** Writes one into `folder`, for what runs a file. */
export function unpacked (name, folder) {
  mkdirSync(folder, { recursive: true })
  const at = join(folder, `${name}.wasm`)
  writeFileSync(at, kept(name))
  return at
}
