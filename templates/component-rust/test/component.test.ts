import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// A component cannot run in Node: `orivon-sdk test` says so, and the browser runs the official vectors when it installs the folder as an
// unpacked integration. What can be held here is that the manifest, the Rust source and the build output agree with one another.
const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SITE = join(ROOT, 'site')
const entry = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8')).integrations[0]
const rust = readFileSync(join(ROOT, 'src', 'lib.rs'), 'utf8')
const built = existsSync(join(SITE, entry.module))

describe('{{name}}', () => {
  it('is declared as a component the browser enters through the provider interface', () => {
    expect(entry.hosting).toBe('component')
    expect(entry.export).toBe('orivon:integration/provider')
    expect(entry.entry).toBeUndefined()
  })

  it('answers in Rust the code and the namespace the manifest declares', () => {
    expect(rust).toContain(`const CODE: &str = "${entry.codes[0]}";`)
    expect(rust).toContain(`const NAMESPACE: &str = "${entry.namespaces[0]}";`)
  })

  it.skipIf(!built)('names the module it was built to, with the jco output beside it', () => {
    const module = join(SITE, entry.module)
    expect(createHash('sha256').update(readFileSync(module)).digest('hex')).toBe(entry.hash)
    const name = basename(entry.module, '.wasm')
    expect(existsSync(join(dirname(module), `${name}.p2`, `${name}.js`))).toBe(true)
  })
})
