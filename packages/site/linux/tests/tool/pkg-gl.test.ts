import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

const recipe = readFileSync(new URL('../../gpu/gl/build.sh', import.meta.url), 'utf8')
const has = (command: string) => { try { execFileSync(command, ['--version'], { stdio: 'ignore' }); return true } catch { return false } }

describe.skipIf(!has('pkg-config'))('the libraries of desktop OpenGL, asked of pkg-config without the SDK', () => {
  test.each([['egl', 'gl'], ['glesv2', 'gl'], ['gl', 'egl', 'glesv2']])('stand before EGL and ES: %s %s %s', (...names) => {
    const folder = mkdtempSync(join(tmpdir(), 'pc-'))
    try {
      const pc = (name: string, libs: string) => writeFileSync(join(folder, `${name}.pc`), `Name: ${name}\nDescription: x\nVersion: 1\nLibs: ${libs}\n`)
      pc('gl', /Name: gl\\n.*?Libs: -L\$\{libdir\} (.*?)\\n/.exec(recipe)?.[1] ?? '')
      pc('egl', '-lEGL -lGLESv2')
      pc('glesv2', '-lGLESv2')
      const line = execFileSync('pkg-config', ['--static', '--libs', ...names], { env: { ...process.env, PKG_CONFIG_LIBDIR: folder, PKG_CONFIG_PATH: '' }, encoding: 'utf8' }).trim()
      expect(line.split(' ')).toEqual(['-lGL', '-lEGL', '-lGLESv2'])
    } finally { rmSync(folder, { recursive: true, force: true }) }
  })
})
