// What `build` reads from a project and says when it fails, without a compiler.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildPath, collectShare, noChoice, readProject, STRIP } from '../../tool/build.js'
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
    // A Makefile that keeps its libraries in config.mk, as the suckless programs do.
    expect(setsOf(project('mk', { Makefile: 'include config.mk\n', 'config.mk': 'LIBS = -lm -lX11 -lXft\n', 'x.c': '' }))).toEqual(['x11'])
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

describe('an installed program', () => {
  it('keeps what it put below the libraries share, as Xt programs do their app-defaults', () => {
    const stage = project('stage', { 'orivon/app/share/app/one': 'a', 'orivon/app/share/man/x.1': 'b', 'cache/libs/fork/share/X11/app-defaults/XCalc': 'c' })
    const to = join(work, 'collected')
    collectShare(stage, '/cache/libs/fork', to)
    expect(existsSync(join(to, 'X11/app-defaults/XCalc'))).toBe(true)
    expect(existsSync(join(to, 'app/one'))).toBe(true)
    expect(existsSync(join(to, 'man'))).toBe(false)
  })
})

describe('a build finds programs', () => {
  it('among the tools a set brings for this computer too, as Qt has its lrelease', () => {
    const at = buildPath('/kit', '/libs/eh', '/proj', '/usr/bin').split(delimiter)
    expect(at).toContain(join('/libs/eh', 'host/linux-x64/bin'))
    expect(at.indexOf(join('/libs/eh', 'host/linux-x64/bin'))).toBeLessThan(at.indexOf('/usr/bin'))
  })
})

describe("a build's strip", () => {
  it('leaves a WebAssembly program as it is, and goes on for anything else', () => {
    const dir = project('strip', { 'build/orivon-bin/strip': STRIP, 'a.wasm': new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]), 'b.txt': 'no program' })
    const run = (file: string) => spawnSync('sh', [join(dir, 'build/orivon-bin/strip'), join(dir, file)], { encoding: 'utf8' })
    expect(run('a.wasm').status).toBe(0)
    expect(run('b.txt').status).not.toBe(0)
  })
  it('writes what -o names, where the next line of a Makefile looks for it', () => {
    const dir = project('strip-o', { 'build/orivon-bin/strip': STRIP, 'a.wasm': new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]) })
    const run = spawnSync('sh', [join(dir, 'build/orivon-bin/strip'), '-o', join(dir, 'out'), join(dir, 'a.wasm')], { encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(existsSync(join(dir, 'out'))).toBe(true)
  })
})

describe('a build kind', () => {
  const gtk = (): string => project('gtk-kind', { 'meson.build': "dependency('gtk4')\n" })
  it('is said at once where a set asked for is not made for it', () => {
    expect(() => readProject(gtk(), { kind: 'eh', env: {}, say: () => {} })).toThrow('"gtk4" is not made for the eh build')
    expect(() => readProject(gtk(), { libs: ['qt6'], kind: 'fork', env: {}, say: () => {} })).toThrow('"qt6" is not made for the fork build')
    expect(readProject(gtk(), { env: {}, say: () => {} }).kind).toBe('fork')
  })
})

describe('a build with several programs', () => {
  it('says the name asked for is not among them', () => {
    expect(noChoice('out', ['one', 'two'], 'three')).toContain('no program "three"')
    expect(noChoice('out', ['one', 'two'], undefined)).toContain('name one')
  })
})

describe('a failed build', () => {
  it('does not list the C and C++ libraries of the compiler, which a configure only probes for', () => {
    expect(explain('wasm-ld: error: unable to find library -lc++\nwasm-ld: error: unable to find library -lc++abi\nwasm-ld: error: unable to find library -lstdc++', PROVIDES)).toEqual([])
  })

  it('says that GTK here has no X11 parts, where a program includes them', () => {
    for (const header of ['gdk/gdkx.h', 'gdk/x11/gdkx.h']) expect(explain(`a.c:1:10: fatal error: '${header}' file not found`).join()).toContain('Wayland only')
  })

  it('says that GTK 2 is not there and how a program that has both asks for GTK 3', () => {
    expect(explain("No package 'gtk+-2.0' found").join()).toContain('--enable-gtk3')
  })

  it('names the set a missing header belongs to', () => {
    expect(explain("x.c:11:10: fatal error: 'X11/Xatom.h' file not found", PROVIDES)[0]).toContain('set "x11" (a set of the fork build only)')
    expect(explain("a.c:1:1: fatal error: 'foo/bar.h' file not found", PROVIDES)[0]).toContain('a header no added library has')
  })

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

describe('a set the build kind lacks', () => {
  it('is left out of what is added, not only said to be', () => {
    const dir = project('optional-x', { 'CMakeLists.txt': 'find_package(Qt6 REQUIRED)\nfind_package(X11)\n' })
    const said: string[] = []
    expect(readProject(dir, { env: {}, say: (line: string) => { said.push(line) } }).libs).toEqual(['qt6'])
    expect(said.join()).toContain('"x11" is not made for the eh build')
  })
})
