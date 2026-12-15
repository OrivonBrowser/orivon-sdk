import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const FIXTURES = join(import.meta.dirname, 'fixtures')
const TSC = join(import.meta.dirname, '..', '..', '..', 'node_modules', 'typescript', 'bin', 'tsc')

/** The compiler's output for the project in `fixtures/<name>`, and whether it passed. */
function compile (name: string): { ok: boolean, said: string } {
  const ran = spawnSync(process.execPath, [TSC, '--noEmit', '-p', join(FIXTURES, name, 'tsconfig.json')], { encoding: 'utf8' })
  return { ok: ran.status === 0, said: `${ran.stdout}${ran.stderr}`.trim() }
}

describe('what a project that installed orivon-sdk is told by its compiler', () => {
  it('has no type for window.orivon until the package is named, which makes the checks below mean something', () => {
    const { ok, said } = compile('bare')
    expect(ok).toBe(false)
    expect(said).toContain("Property 'orivon' does not exist on type 'Window")
  })

  it('types window.orivon and isOrivon() from an import of the package, with no tsconfig setting', () => {
    const { ok, said } = compile('import')
    expect(said).toBe('')
    expect(ok).toBe(true)
  })

  it('types the global orivon as possibly undefined, the same on window and globalThis, since it is in any other browser: a call needs a check first', () => {
    const { ok, said } = compile('maybe')
    expect(said).toBe('')
    expect(ok).toBe(true)
  })

  it('types the import of orivon as the Orivon of the contracts, exactly, so a call needs no check first', () => {
    const { ok, said } = compile('imported')
    expect(said).toBe('')
    expect(ok).toBe(true)
  })

  it('types window.orivon from orivon-sdk/globals alone', () => {
    const { ok, said } = compile('globals')
    expect(said).toBe('')
    expect(ok).toBe(true)
  })

  it('types the electron module for a project that does not install Electron, from orivon-sdk/types/electron', () => {
    const { ok, said } = compile('electron')
    expect(said).toBe('')
    expect(ok).toBe(true)
  })
})
