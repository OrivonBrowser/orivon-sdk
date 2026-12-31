import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

const recipe = readFileSync(new URL('../libs/freetype.sh', import.meta.url), 'utf8')
const mend = /^subpixel \(\) \{[\s\S]*?^\}/m.exec(recipe)?.[0] ?? 'subpixel () { return 1; }'

describe.skipIf(process.platform !== 'linux')('FreeType as Ubuntu builds it', () => {
  test('colours letters for an LCD screen by subpixel', () => {
    const work = mkdtempSync(join(tmpdir(), 'ft-'))
    try {
      const options = join(work, 'ftoption.h')
      writeFileSync(options, '/* #define FT_CONFIG_OPTION_SUBPIXEL_RENDERING */\n')
      execFileSync('bash', ['-c', `${mend}\nsubpixel "${options}"`])
      expect(readFileSync(options, 'utf8')).toBe('#define FT_CONFIG_OPTION_SUBPIXEL_RENDERING\n')
    } finally { rmSync(work, { recursive: true, force: true }) }
  })
})
