// What a configure that stops is said to lack: its own reason, not every library it tried on the way.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, test } from 'vitest'
import { configureAndMake } from '../../tool/configure.js'
import { explain, guessedNo } from '../../tool/missing.js'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

// As Grace 5.1.25 checks for Motif, by a program it runs, after libraries of other systems.
const SCRIPT = `checking for main in -lnsl
if test "$cross_compiling" = yes; then :
  acx_cv_motif="no"
else
  : run it
fi
as_fn_error $? "M*tif has not been found" "$LINENO" 5
`
const LOG = `configure:1: checking for main in -lnsl
wasm-ld: error: unable to find library -lnsl
configure:2: checking for a Motif >= 1002 compatible API
configure:2: result: no
configure:7: error: M*tif has not been found
acx_cv_motif=no
`

describe('a check that has to run its program', () => {
  it('is named, with the line that answers it', () => {
    expect(guessedNo(SCRIPT, LOG)).toContain('"configure": ["acx_cv_motif=yes"]')
  })
  it('is not blamed where it was answered, or where the script stopped elsewhere', () => {
    expect(guessedNo(SCRIPT, LOG.replace('motif=no', 'motif=yes'))).toBeUndefined()
    expect(guessedNo(`exit\n${SCRIPT}`, LOG.replace('configure:7:', 'configure:1:'))).toBeUndefined()
  })
  test.skipIf(process.platform === 'win32')('is said at the end of the build', async () => {
    dir = mkdtempSync(join(tmpdir(), 'configure-words-'))
    mkdirSync(join(dir, 'bin'))
    writeFileSync(join(dir, 'bin/orivon-configure'), '#!/bin/sh\nexit 1\n')
    chmodSync(join(dir, 'bin/orivon-configure'), 0o755)
    writeFileSync(join(dir, 'configure'), SCRIPT)
    const env = { ...process.env, PATH: `${join(dir, 'bin')}:${process.env['PATH'] ?? ''}` }
    await expect(configureAndMake(dir, { args: [], out: join(dir, 'build/orivon'), env, say: () => {}, log: () => LOG })).rejects.toThrow('acx_cv_motif=yes')
  })
})

describe('the libraries a configure tried before it stopped', () => {
  it('are not called missing: it went on without them', () => {
    expect(explain(`configure: error: M*tif has not been found\n${LOG}`)).toEqual([])
  })
  it('are, where its last check or its words want one', () => {
    expect(explain('configure:3: checking for x in -lnsl\nerror: unable to find library -lnsl\nconfigure:9: error: no nsl')).toHaveLength(1)
    expect(explain('configure:3: checking for x in -lfoo\nerror: unable to find library -lfoo\nconfigure:5: checking size\nconfigure:9: error: Foo is needed')).toHaveLength(1)
  })
})

describe('a build that stops for what WebAssembly is not', () => {
  it('is told what to do about a variable an old header defines, and a program the build runs', () => {
    const twice = (system: 'meson' | 'cmake' | 'qmake' | 'configure' | 'make'): string => explain('wasm-ld: error: duplicate symbol: prefs', {}, system).join()
    // Each takes the flag by a word of its own, and passes over or stops at the others'.
    const words = { meson: '"-Dc_link_args=', cmake: '"-DCMAKE_EXE_LINKER_FLAGS=', qmake: '"QMAKE_LFLAGS+=', configure: '"LDFLAGS=', make: '"CC=orivon-cc ' } as const
    for (const [system, word] of Object.entries(words)) expect(twice(system as keyof typeof words)).toContain(`${word}-Wl,--allow-multiple-definition"`)
    expect(explain('/bin/sh: 1: ./buildinfo: Exec format error').join()).toContain('./buildinfo: the build runs')
  })
})
