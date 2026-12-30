// What `orivon-sdk linux env` sets for a build of one's own.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { environment } from '../../tool/libs.js'

const work = mkdtempSync(join(tmpdir(), 'env-'))
const kit = join(work, 'kit')
mkdirSync(join(kit, 'toolchain/llvm/bin'), { recursive: true })
writeFileSync(join(kit, 'toolchain/llvm/bin/clang'), '')
mkdirSync(join(work, 'libs/fork'), { recursive: true })
afterAll(() => { rmSync(work, { recursive: true, force: true }) })

describe('linux env', () => {
  it('names the CMake toolchain file of the kit, so that a plain cmake builds for a tab', async () => {
    const set = await environment('fork', { env: { ORIVON_KIT: kit, ORIVON_LIBS: join(work, 'libs') }, say: () => {} })
    expect(set.CMAKE_TOOLCHAIN_FILE).toBe(join(kit, 'share/orivon.cmake'))
  })
})
