// The font settings a site is served with, asked by this computer's fontconfig where it has one.
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { CONFIG, FONT_DIR } from '../serve/files.js'

const DEJAVU = '/usr/share/fonts/truetype/dejavu'
const able = existsSync(join(DEJAVU, 'DejaVuSerif.ttf')) && spawnSync('fc-match', ['--version']).status === 0

describe.skipIf(!able)('the fonts of a site', () => {
  const work = mkdtempSync(join(tmpdir(), 'fonts-'))
  afterAll(() => { rmSync(work, { recursive: true, force: true }) })
  if (able) {
    mkdirSync(join(work, 'fonts'))
    // A serif a site added, whose name lists it first.
    copyFileSync(join(DEJAVU, 'DejaVuSerif.ttf'), join(work, 'fonts', 'AAA.ttf'))
    for (const name of ['DejaVuSans.ttf', 'DejaVuSansMono.ttf']) copyFileSync(join(DEJAVU, name), join(work, 'fonts', name))
    writeFileSync(join(work, 'fonts.conf'), CONFIG.replace(FONT_DIR, join(work, 'fonts')).replace(/<cachedir>[^<]*<\/cachedir>\n/g, '').replace('</dir>', `</dir><cachedir>${join(work, 'cache')}</cachedir>`))
  }
  const family = (name: string): string => execFileSync('fc-match', ['-f', '%{family}', name], { env: { ...process.env, FONTCONFIG_FILE: join(work, 'fonts.conf') } }).toString()

  it.each(['Sans', 'sans-serif', 'Sans Serif', 'Arial', 'Cantarell', 'No Such Font', 'serif'])('answers %s with DejaVu Sans', (name) => {
    expect(family(name)).toBe('DejaVu Sans')
  })
  it.each(['Source Code Pro', 'Courier New', 'Ubuntu Mono', 'Consolas'])('answers %s with the fixed-width face', (name) => {
    expect(family(name)).toBe('DejaVu Sans Mono')
  })
  it('keeps a font asked for by its name, and monospace', () => {
    expect(family('DejaVu Serif')).toBe('DejaVu Serif')
    expect(family('monospace')).toBe('DejaVu Sans Mono')
  })
})
