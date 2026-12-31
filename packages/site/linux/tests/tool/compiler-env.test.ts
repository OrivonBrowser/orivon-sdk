import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { compilerEnv } from '../../tool/kit.js'

const folders: string[] = []
const kit = (version: string) => {
  const at = mkdtempSync(join(tmpdir(), 'kit-'))
  folders.push(at)
  writeFileSync(join(at, 'VERSION'), `orivon-wasix ${version}\nplatform linux-x64\n`)
  return at
}
afterAll(() => { for (const at of folders) rmSync(at, { recursive: true, force: true }) })

describe('what an older kit is told besides the project\'s own flags', () => {
  test.each(['0.3.0', '0.4.0', '0.4.1'])('%s makes no tail call of its own, which would hand on a struct from a frame that is gone', (version) => {
    expect(compilerEnv(kit(version), {})).toEqual({ CCC_OVERRIDE_OPTIONS: '# +-fno-optimize-sibling-calls' })
  })

  test('keeps what the developer put in the same variable, and adds itself once', () => {
    const old = kit('0.4.0')
    const told = compilerEnv(old, { CCC_OVERRIDE_OPTIONS: '# x-Werror' })
    expect(told).toEqual({ CCC_OVERRIDE_OPTIONS: '# x-Werror +-fno-optimize-sibling-calls' })
    expect(compilerEnv(old, told)).toEqual(told)
  })

  test.each(['0.2.0', '0.4.2', '0.5.0', '0.4.10'])('%s is told nothing', (version) => {
    expect(compilerEnv(kit(version), {})).toEqual({})
  })
})
