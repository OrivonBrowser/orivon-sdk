// Where the SDK finds the shim: the folder ORIVON_SHIM_ROOT names, or else the installed package.
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shimRoot } from '../src/shim-location.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

/** A folder that holds a package.json with `name`. */
function packageFolder (name: string): string {
  const folder = temporary()
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, version: '0.0.0' }))
  return folder
}

describe('shimRoot', () => {
  it('answers the folder ORIVON_SHIM_ROOT names when its package.json is the shim\'s', () => {
    const folder = packageFolder('orivon-shim')
    expect(shimRoot({ ORIVON_SHIM_ROOT: folder })).toBe(folder)
  })

  it('makes a relative name absolute', () => {
    // On the drive of the working folder: Windows has no relative name from one drive to another.
    const folder = mkdtempSync(join(process.cwd(), '.orivon-sdk-test-'))
    try {
      writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'orivon-shim', version: '0.0.0' }))
      const named = relative(process.cwd(), folder)
      expect(named).not.toBe(folder)
      expect(shimRoot({ ORIVON_SHIM_ROOT: named })).toBe(folder)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('names the variable when the folder has no package.json', () => {
    const folder = temporary()
    expect(() => shimRoot({ ORIVON_SHIM_ROOT: folder })).toThrow(words.shimRootNotShim('ORIVON_SHIM_ROOT', folder))
    expect(words.shimRootNotShim('ORIVON_SHIM_ROOT', folder)).toContain('ORIVON_SHIM_ROOT')
  })

  it('names the variable when the package.json is another package\'s or is not JSON', () => {
    const other = packageFolder('left-pad')
    expect(() => shimRoot({ ORIVON_SHIM_ROOT: other })).toThrow(words.shimRootNotShim('ORIVON_SHIM_ROOT', other))
    const broken = temporary()
    writeFileSync(join(broken, 'package.json'), '{ not json')
    expect(() => shimRoot({ ORIVON_SHIM_ROOT: broken })).toThrow(words.shimRootNotShim('ORIVON_SHIM_ROOT', broken))
  })

  it('names the variable when the folder is not there', () => {
    const gone = join(temporary(), 'nothing', 'here')
    expect(() => shimRoot({ ORIVON_SHIM_ROOT: gone })).toThrow(words.shimRootNotShim('ORIVON_SHIM_ROOT', gone))
  })

  it('answers the installed orivon-shim when the variable is not set, or is empty', () => {
    const installed = shimRoot({})
    expect(JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')).name).toBe('orivon-shim')
    expect(realpathSync(installed)).toBe(realpathSync(join(import.meta.dirname, '..', '..', '..', 'node_modules', 'orivon-shim')))
    expect(shimRoot({ ORIVON_SHIM_ROOT: '' })).toBe(installed)
  })

  it('reads process.env when it is given no environment', () => {
    const folder = packageFolder('orivon-shim')
    const before = process.env['ORIVON_SHIM_ROOT']
    process.env['ORIVON_SHIM_ROOT'] = folder
    try {
      expect(shimRoot()).toBe(folder)
    } finally {
      if (before === undefined) delete process.env['ORIVON_SHIM_ROOT']
      else process.env['ORIVON_SHIM_ROOT'] = before
    }
  })
})
