import { execFileSync } from 'node:child_process'
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const scanner = join(dirname(fileURLToPath(import.meta.url)), '../libs/scanner')
const has = (() => { try { execFileSync('wayland-scanner', ['--version'], { stdio: 'ignore' }); execFileSync('cc', ['--version'], { stdio: 'ignore' }); return true } catch { return false } })()
const protocol = (body: string): string => `<?xml version="1.0"?><protocol name="t">${body}</protocol>`
const BASE = protocol('<interface name="xdg_thing" version="1"><request name="destroy" type="destructor"/><request name="of"><arg name="s" type="object" interface="wl_surface"/></request></interface>')
// A second protocol that uses the first one's interface, as xdg-dialog uses xdg-shell's xdg_toplevel.
const OVER = protocol('<interface name="xdg_over" version="1"><request name="of"><arg name="t" type="object" interface="xdg_thing"/></request></interface>')

describe.skipIf(!has)('the protocol tables of a library built for a page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scanner-'))
  const env = { ...process.env, ORIVON_LIB: 'gtk-3', PATH: `${scanner}${delimiter}${process.env.PATH ?? ''}` }
  writeFileSync(join(dir, 'base.xml'), BASE)
  writeFileSync(join(dir, 'over.xml'), OVER)
  // meson's wayland module puts --include-core-only after the two files.
  const made = (mode: string, xml: string, out: string, ...after: string[]): string => {
    execFileSync(join(scanner, 'wayland-scanner'), [mode, join(dir, xml), join(dir, out), ...after], { env })
    return readFileSync(join(dir, out), 'utf8')
  }
  afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

  it('have names of their own, in the header and the code alike, so a program\'s table of the same name is another', () => {
    for (const mode of ['private-code', 'client-header']) {
      for (const after of [[], ['--include-core-only']]) {
        const text = made(mode, 'base.xml', mode, ...after)
        expect(text.startsWith('#define xdg_thing_interface orivon_gtk_3_xdg_thing_interface\n')).toBe(true)
        expect(text).not.toContain('#define wl_surface_interface')
      }
    }
  })

  // Qt's CMake files give the scanner the mode alone and redirect both files.
  it('have them too when the XML comes on stdin and the code goes to stdout', () => {
    for (const mode of ['private-code', 'client-header']) {
      // The scanner seeks its input, so stdin is the file itself and no pipe.
      const stdin = openSync(join(dir, 'base.xml'), 'r')
      const text = execFileSync(join(scanner, 'wayland-scanner'), ['--include-core-only', mode], { env, stdio: [stdin, 'pipe', 'inherit'], encoding: 'utf8' })
      closeSync(stdin)
      expect(text.startsWith('#define xdg_thing_interface orivon_gtk_3_xdg_thing_interface\n')).toBe(true)
    }
  })

  it('are whole across two protocols: no table refers to a name none defines', () => {
    const objects = ['base', 'over'].map(name => {
      made('private-code', `${name}.xml`, `${name}.c`)
      execFileSync('cc', ['-c', join(dir, `${name}.c`), '-o', join(dir, `${name}.o`), ...includes()])
      return join(dir, `${name}.o`)
    })
    const symbols = execFileSync('nm', objects, { encoding: 'utf8' })
    const defined = new Set([...symbols.matchAll(/ [DRdr] (\w+_interface)$/gm)].map(m => m[1]))
    const wanted = [...symbols.matchAll(/ U (\w+_interface)$/gm)].map(m => m[1] ?? '').filter(n => !n.startsWith('wl_'))
    expect(wanted.filter(n => !defined.has(n))).toEqual([])
  })
})

function includes(): string[] {
  return execFileSync('pkg-config', ['--cflags', 'wayland-client'], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean)
}
