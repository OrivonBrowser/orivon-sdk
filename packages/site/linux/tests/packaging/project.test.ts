// What `build` reads from a project and says when it fails, without a compiler.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { kindFor, setsOf, systemOf } from '../../tool/detect.js'
import { explain } from '../../tool/missing.js'
import { choose, programs } from '../../tool/product.js'
import { PROVIDES } from '../../tool/sets.js'

const work = mkdtempSync(join(tmpdir(), 'project-test-'))
afterAll(() => { rmSync(work, { recursive: true, force: true }) })
const project = (name: string, files: Record<string, string | Uint8Array>): string => {
  const dir = join(work, name)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  return dir
}

describe('a project', () => {
  it('is built by what it holds, with the sets its build files name', () => {
    const gtk = project('gtk', { 'configure.ac': 'PKG_CHECK_MODULES(GTK, gtk+-3.0)\n' })
    expect([systemOf(gtk), setsOf(gtk)]).toEqual(['configure', ['gtk3']])
    const qt = project('qt', { 'CMakeLists.txt': 'find_package(Qt6 REQUIRED COMPONENTS Widgets)\n' })
    expect([systemOf(qt), setsOf(qt), kindFor(setsOf(qt))]).toEqual(['cmake', ['qt6'], 'eh'])
    // Either of two versions: the newer.
    expect(setsOf(project('both', { 'meson.build': "dependency('gtk4')\n# gtk+-3.0 once\ndependency('gtk+-3.0')\n" }))).toEqual(['gtk4'])
    expect(setsOf(project('plain', { Makefile: 'all:\n' }))).toEqual(['base'])
    // A qmake project is named by its .pro file, and a Makefile beside it is what qmake wrote.
    const pro = project('pro', { 'clock.pro': 'QT += widgets\n', Makefile: 'all:\n' })
    expect([systemOf(pro), setsOf(pro), kindFor(setsOf(pro))]).toEqual(['qmake', ['qt6'], 'eh'])
    // A Makefile that asks pkg-config by name.
    expect(setsOf(project('vk', { Makefile: 'x:\n\tcc `$(PKG_CONFIG) --cflags --libs vulkan wayland-client`\n' }))).toEqual(['vulkan'])
    expect(setsOf(project('es', { Makefile: 'L = $(shell pkg-config --libs egl glesv2)\n' }))).toEqual(['gl'])
    expect(setsOf(project('desktop', { Makefile: 'L = $(shell pkg-config --libs gl)\n' }))).toEqual(['libgl'])
  })

  it('is a make project where the Makefile only runs those below it', () => {
    const old = project('old', { Makefile: 'linux:\n\tcd source; $(MAKE) -f Makefile.linux\n', 'source/main.c': '', 'makefiles/Makefile.linux': 'LIBS=-lXm -lXt -lX11\n' })
    expect([systemOf(old), setsOf(old)]).toEqual(['make', ['x11']])
    expect(systemOf(project('scripts', { Makefile: 'all:\n\t$(MAKE) -C web\n', 'web/app.ts': '' }))).toBeUndefined()
  })

  it('ships the program the build made, not its objects', () => {
    const header = [0, 97, 115, 109, 1, 0, 0, 0]
    const linking = [0, 8, 7, ...Buffer.from('linking')]
    const out = project('out', { 'app': Uint8Array.from(header), 'main.o': Uint8Array.from(header), 'obj/part': Uint8Array.from([...header, ...linking]), 'text': 'hello' })
    expect(programs(out)).toEqual(['app'])
    expect(choose(['src/one', 'src/two'], undefined, 'two')).toBe('src/two')
    expect(choose(['src/one', 'src/two'], 'one', 'other')).toBe('src/one')
    expect(choose(['src/one', 'src/two'], undefined, 'other')).toBeUndefined()
  })
})

describe('a failed build', () => {
  it('says what is missing by the name of the package', () => {
    const said = explain('meson.build:2:0: ERROR: Dependency "libcurl" not found\nintltoolize: command not found\nwasm-ld: error: unable to find library -lc', PROVIDES)
    expect(said).toContainEqual(expect.stringContaining('libcurl is not among the libraries'))
    expect(said.join('\n')).not.toContain('libc:')
    expect(explain("No package 'gtk4' found", PROVIDES)).toEqual([expect.stringContaining('linux libs add gtk4')])
    // What a configure log holds of its own probes is not a lack; its last error is.
    const configure = "conftest.c: fatal error: 'minix/config.h' file not found\nconfigure: error: xsltproc is required for the documentation\nconfigure: exit 1"
    expect(explain(configure, PROVIDES)).toEqual([expect.stringContaining('sudo apt install xsltproc')])
  })
})
