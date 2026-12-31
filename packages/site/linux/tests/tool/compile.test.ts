// What each build system is told as a project is built, with every tool replaced by one that writes down its words.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compile } from '../../tool/build.js'

const FIRST = '-Wl,--allow-multiple-definition'
let dir = ''
let env: NodeJS.ProcessEnv = {}
const tool = (name: string, does = ''): void => { writeFileSync(join(dir, 'bin', name), `#!/bin/sh\necho "\${0##*/} $*" >> "$SAID"\n${does}\n`, { mode: 0o755 }) }
const said = (): string[] => readFileSync(join(dir, 'said'), 'utf8').split('\n').filter((line) => line !== '')
type System = Parameters<typeof compile>[0]['system']
const build = async (system: System, configure: string[] = [], libs = ['base']): Promise<unknown> =>
  await compile({ dir: join(dir, 'app'), system, libs, kind: 'fork', name: 'app', program: undefined, configure, say: () => {} }, env)
const source = (name: string, text = ''): void => { writeFileSync(join(dir, 'app', name), text) }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'compile-'))
  for (const name of ['app', 'bin', 'prefix/bin']) mkdirSync(join(dir, name), { recursive: true })
  env = { PATH: [join(dir, 'bin'), process.env['PATH'] ?? ''].join(delimiter), SAID: join(dir, 'said'), ORIVON_KIT: join(dir, 'kit'), ORIVON_PREFIX: join(dir, 'prefix') }
  writeFileSync(join(dir, 'said'), '')
})
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe.skipIf(process.platform === 'win32')('a Meson project', () => {
  const program = (name: string): object => ({ name, type: 'executable', build_by_default: true, filename: [join(dir, 'app/build/orivon', name)], target_sources: [{ compiler: ['orivon-cc'] }] })
  const targets = (...names: string[]): void => { writeFileSync(join(dir, 'targets'), JSON.stringify(names.map(program))) }
  beforeEach(() => {
    source('meson.build')
    source('ui.gresource.xml')
    tool('meson', `case $1 in setup) : > "$2/build.ninja" ;; introspect) cat "${join(dir, 'targets')}" ;; esac`)
  })

  it('of several programs is asked about before it compiles, and again only while its build file names several', async () => {
    targets('a', 'b')
    tool('ninja')
    await expect(build('meson')).rejects.toThrow('makes 2 programs')
    expect(said().some((line) => line.startsWith('ninja'))).toBe(false)
    // Meson's list is the last configure's until ninja has read the changed build file.
    writeFileSync(join(dir, 'next'), JSON.stringify([program('a')]))
    tool('ninja', `case $* in *build.ninja) cp "${join(dir, 'next')}" "${join(dir, 'targets')}" ;; esac`)
    await build('meson')
    expect(said().at(-1)).toBe(`ninja -C ${join(dir, 'app/build/orivon')}`)
  })

  it('keeps its precompiled header and its resources beside link flags of the developer', async () => {
    targets('a')
    tool('ninja')
    await build('meson', [`-Dc_link_args=${FIRST}`])
    const setup = said().find((line) => line.startsWith('meson setup'))
    expect(setup).not.toContain('b_pch')
    expect(setup).toContain(`-Dc_link_args=${FIRST} -Wl,-u,ui_get_resource`)
    expect(readFileSync(join(dir, 'app/build/orivon-tools/orivon-c++'), 'utf8')).toContain('-include-pch')
  })
})

describe.skipIf(process.platform === 'win32')('a CMake project', () => {
  // What CMake's file API and its Makefile say of two programs.
  const reply = `o=$4; mkdir -p "$o/.cmake/api/v1/reply" "$o/CMakeFiles"; : > "$o/CMakeFiles/Makefile2"
for n in a b; do
  echo "all: CMakeFiles/$n.dir/all" >> "$o/CMakeFiles/Makefile2"
  echo '{"name":"'$n'","type":"EXECUTABLE","paths":{"build":"."},"artifacts":[{"path":"'$n'"}]}' > "$o/.cmake/api/v1/reply/target-$n.json"
done`

  it('of several programs is asked about before it compiles', async () => {
    source('CMakeLists.txt')
    tool('cmake', `[ "$1" = -S ] || exit 0; ${reply}`)
    await expect(build('cmake')).rejects.toThrow('makes 2 programs')
    expect(said().some((line) => line.startsWith('cmake --build'))).toBe(false)
  })

  it('is given the file that makes libraries static and headers text, with Qt too', async () => {
    source('CMakeLists.txt')
    source('ui.gresource.xml')
    tool('cmake')
    await build('cmake', [`-DCMAKE_EXE_LINKER_FLAGS=${FIRST}`])
    await build('cmake', [], ['qt6'])
    const [own, qt] = said().filter((line) => line.startsWith('cmake -S')).map((line) => /-DCMAKE_PROJECT_INCLUDE=(\S+)/.exec(line)?.[1] ?? '')
    expect(own).toMatch(/\/static\.cmake$/)
    expect(readFileSync(String(qt), 'utf8')).toContain('/static.cmake")')
    expect(said()[0]).toContain(`${FIRST} -Wl,-u,ui_get_resource`)
    expect(said()[0]).not.toContain('PRECOMPILE')
  })
})

describe.skipIf(process.platform === 'win32')('the other build systems', () => {
  it('qmake is told to read a precompiled header as text, before the project\'s own words', async () => {
    source('app.pro')
    writeFileSync(join(dir, 'prefix/bin/qmake'), '#!/bin/sh\nfor word; do echo "$word" >> "$SAID"; done\n', { mode: 0o755 })
    tool('make')
    await build('qmake', ['CONFIG+=mine'])
    const words = said()
    expect(words.filter((word) => word.endsWith('FLAGS_USE_PRECOMPILE=-Xclang -include -Xclang ${QMAKE_PCH_INPUT}'))).toHaveLength(2)
    expect(words.findIndex((word) => word.includes('USE_PRECOMPILE'))).toBeLessThan(words.indexOf('CONFIG+=mine'))
  })

  it('make starts again without the Makefile that a .DEFAULT rule would be asked for', async () => {
    source('Makefile', 'all:\n.DEFAULT:\n')
    tool('make')
    await build('make')
    expect(said()[0]).toContain(' -B --eval=Makefile: ;')
    await build('make')
    expect(said()[1]).not.toContain('-B')
  })

  it('a configure script keeps the resources beside LDFLAGS of the developer', async () => {
    source('configure')
    source('ui.gresource.xml')
    tool('orivon-configure')
    tool('make')
    await build('configure', [`LDFLAGS=${FIRST}`])
    expect(said()[0]).toContain(`LDFLAGS=${FIRST} -Wl,-u,ui_get_resource`)
    expect(existsSync(join(dir, 'app/build/orivon'))).toBe(true)
  })
})
