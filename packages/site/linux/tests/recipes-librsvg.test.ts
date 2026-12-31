import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

const recipe = readFileSync(new URL('../libs/librsvg.sh', import.meta.url), 'utf8')
const mend = /^wide_time \(\) \{[\s\S]*?^\}/m.exec(recipe)?.[0] ?? 'wide_time () { return 1; }'

describe.skipIf(process.platform !== 'linux')("the time GLib's bindings pass to C", () => {
  test('is as wide as time_t: a long is half of it in a page', () => {
    const work = mkdtempSync(join(tmpdir(), 'rsvg-'))
    try {
      const crate = join(work, 'registry/src/index/glib-sys-0.19.0/src')
      mkdirSync(crate, { recursive: true })
      writeFileSync(join(crate, 'lib.rs'), '    pub fn g_date_set_time_t(date: *mut GDate, timet: c_long);\n')
      execFileSync('bash', ['-c', `${mend}\nwide_time`], { env: { ...process.env, HOMES: work } })
      expect(readFileSync(join(crate, 'lib.rs'), 'utf8')).toContain('timet: i64);')
    } finally { rmSync(work, { recursive: true, force: true }) }
  })
})
