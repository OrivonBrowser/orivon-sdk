// `orivon-sdk init` in the folder of a Linux program: what it recognises and what it writes.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { implicitLinux } from '../src/linux/implicit.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { run as cli, temporary } from './bundle-support.ts'
import { managerScript, pathWith, writeStandIn } from './stand-in.ts'

const made = (files: Record<string, string | Buffer>): string => {
  const root = temporary()
  writeFiles(root, files)
  return root
}
const json = (root: string, file: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, unknown>

/** A module that imports its memory, as a program built with Orivon's C library does, or one that imports nothing. */
const wasm = (memory: boolean): Buffer => Buffer.from(memory
  ? [0, 97, 115, 109, 1, 0, 0, 0, 2, 16, 1, 3, 101, 110, 118, 6, 109, 101, 109, 111, 114, 121, 2, 3, 1, 2]
  : [0, 97, 115, 109, 1, 0, 0, 0])

/** `init` with a stand-in for npm first on the PATH, and what it was asked to install. */
async function run (cwd: string, _env: object, ...argv: string[]) {
  const bin = temporary()
  writeStandIn(bin, 'npm', managerScript('npm', join(bin, 'log')))
  const ran = await cli(cwd, { PATH: pathWith(bin) }, ...argv)
  const log = join(bin, 'log')
  return { ...ran, installs: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] }
}

const C = '#include <stdio.h>\nint main(void) { return 0; }\n'

describe('init in a Linux program', () => {
  it('names a Meson GTK 4 project and writes its block and scripts', async () => {
    const root = made({ 'meson.build': "project('hello', 'c')\ndependency('gtk4')\n", 'main.c': C })
    const ran = await run(root, {}, 'init', '--yes')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toBe('Linux program found (Meson, GTK 4)')
    expect(json(root, 'orivon.json')['linux']).toEqual({ build: true })
    expect(json(root, 'package.json')).toMatchObject({ scripts: { start: 'orivon-sdk start', build: 'orivon-sdk build' }, devDependencies: { 'orivon-sdk': expect.stringMatching(/^\^/) as unknown as string } })
    expect(ran.installs).toEqual([`npm install in ${realpathSync(root)}`])
    expect(ran.out.slice(-2)).toEqual(['Next:', '  npm start'])
  })

  it('takes a program whose documentation is HTML in docs/ for a Linux program', async () => {
    const root = made({ Makefile: 'app: main.c\n\t$(CC) main.c -o app\n', 'main.c': C, 'docs/index.html': '<!doctype html><title>Manual</title>\n' })
    const ran = await run(root, {}, 'init')
    expect(ran.code).toBe(0)
    expect(json(root, 'orivon.json')).toMatchObject({ linux: { build: true } })
  })

  it('takes the flags --libs, --program and --files', async () => {
    const root = made({ 'CMakeLists.txt': 'project(app C)\n', 'main.c': C, 'data/a.txt': 'x' })
    expect((await run(root, {}, 'init', '--libs', 'sdl3,gl', '--program', 'app', '--files', 'data', '--yes')).code).toBe(0)
    expect(json(root, 'orivon.json')['linux']).toEqual({ build: { libs: ['sdl3', 'gl'], program: 'app' }, files: 'data' })
  })

  it('writes a linux template and installs it, to be started with npm start', async () => {
    const root = temporary()
    const ran = await run(root, {}, 'init', 'app', '--template', 'linux-gtk4', '--yes')
    expect(ran.code).toBe(0)
    expect(ran.installs).toEqual([`npm install in ${realpathSync(join(root, 'app'))}`])
    expect(ran.out.slice(-2)).toEqual(['Next, in app:', '  npm start'])
  })

  it('refuses a set there is not, a folder there is not, and a flag of a new project\'s questions', async () => {
    const root = made({ Makefile: 'app: main.c\n\t$(CC) main.c -o app\n', 'main.c': C })
    expect((await run(root, {}, 'init', '--libs', 'gtk9')).code).toBe(1)
    expect((await run(root, {}, 'init', '--files', 'nowhere')).code).toBe(1)
    expect((await run(root, {}, 'init', '--build', 'make')).code).toBe(2)
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
  })

  it('keeps the scripts and fields the project has', async () => {
    const root = made({ 'meson.build': "project('a', 'c')\n", 'package.json': '{"name":"a","scripts":{"start":"mine"}}' })
    expect((await run(root, {}, 'init', '--yes')).code).toBe(0)
    expect(json(root, 'package.json')).toMatchObject({ scripts: { start: 'mine', build: 'orivon-sdk build' } })
  })

  it('names one WASIX program by its file', async () => {
    const root = made({ 'app.wasm': wasm(true) })
    const ran = await run(root, {}, 'init', '--yes')
    expect(ran.out[0]).toBe('Linux program found (a WebAssembly program)')
    expect(json(root, 'orivon.json')['linux']).toEqual({ program: 'app.wasm' })
  })

  it('says a plain WASI program cannot open a window', async () => {
    const root = made({ 'app.wasm': wasm(false) })
    const ran = await run(root, {}, 'init', '--yes')
    expect(ran.code).toBe(1)
    expect(ran.out.join('\n')).toContain('orivon-cc')
  })

  it.each([
    ['a Rust project driven by a Makefile', { Makefile: 'all:\n\tcargo build\n', 'Cargo.toml': '' }],
    ['a Node add-on', { 'binding.gyp': '{}', Makefile: 'all:\n\tnode-gyp build\n', 'a.cc': '' }],
    ['a Makefile that compiles nothing', { Makefile: 'all:\n\techo hi\n' }],
    ['a web app with a C folder', { 'package.json': '{"dependencies":{"vite":"^7.0.0"}}', 'CMakeLists.txt': 'project(x C)\n' }],
    ['an Electron app with a CMake add-on', { 'package.json': '{"devDependencies":{"electron":"^40.0.0"}}', 'CMakeLists.txt': 'project(x C)\n' }]
  ])('leaves %s alone', async (_name, files) => {
    const root = made(files)
    const ran = await run(root, {}, 'init', '--yes')
    expect(ran.out.join('\n')).not.toContain('Linux program')
    expect(existsSync(join(root, 'orivon.json')) && 'linux' in json(root, 'orivon.json')).toBe(false)
  })

  const PAGE = '<!doctype html><title>mine</title>'
  it.each([
    ['a Makefile beside index.html', { 'index.html': PAGE, Makefile: 'app: main.c\n\t$(CC) main.c -o app\n', 'main.c': C }],
    ['C sources and a CMake file beside index.html', { 'index.html': PAGE, 'CMakeLists.txt': 'project(x C)\n', 'main.c': C }],
    ['one WASIX program beside index.html', { 'index.html': PAGE, 'app.wasm': wasm(true) }],
    ['one plain module beside index.html', { 'index.html': PAGE, 'app.wasm': wasm(false) }],
    ['a page in a site folder', { 'public/index.html': PAGE, 'meson.build': "project('a', 'c')\n" }],
    ['a page with a build script of its own', { 'index.html': PAGE, 'package.json': '{"scripts":{"build":"emcc main.c -o app.js"}}', Makefile: 'all:\n\t$(CC) main.c\n', 'main.c': C }]
  ])('leaves a site with %s a site', async (_name, files) => {
    const root = made(files)
    const ran = await run(root, {}, 'init', '--yes')
    expect(ran.out.join('\n')).not.toContain('Linux program')
    expect(ran.out.join('\n')).not.toContain('orivon-cc')
    expect(existsSync(join(root, 'orivon.json')) && 'linux' in json(root, 'orivon.json')).toBe(false)
    expect(implicitLinux(made(files), null)).toBeUndefined()
  })

  it.each([
    ['--program', ['--program', 'app'], { 'index.html': PAGE, Makefile: 'app: main.c\n\t$(CC) main.c -o app\n', 'main.c': C }],
    ['--libs', ['--libs', 'sdl3'], { 'index.html': PAGE, 'CMakeLists.txt': 'project(x C)\n', 'main.c': C }]
  ])('takes a folder with a page for a Linux program with %s, keeping the page', async (_name, flags, files) => {
    const root = made(files)
    expect((await run(root, {}, 'init', ...flags, '--yes')).code).toBe(0)
    expect('linux' in json(root, 'orivon.json')).toBe(true)
    expect(readFileSync(join(root, 'index.html'), 'utf8')).toBe(PAGE)
  })
})

describe('init in a project for an older toolkit', () => {
  it('says that no set holds Qt 5 or GTK 2, and leaves a comma off the sets it names', async () => {
    const qt = await run(made({ 'CMakeLists.txt': 'find_package(Qt5 REQUIRED COMPONENTS Widgets)\n', 'main.cpp': C }), {}, 'init')
    expect(qt.out.join('\n')).toContain('This project asks for Qt 5')
    const gtk = await run(made({ Makefile: 'app: main.c\n\t$(CC) main.c `pkg-config --libs gtk+-2.0`\n', 'main.c': C }), {}, 'init')
    expect(gtk.out.join('\n')).toContain('This project asks for GTK 2')
    const comma = await run(made({ 'meson.build': "project('a', 'c')\n", 'main.c': C }), {}, 'init', '--libs', 'gtk4, sdl3,')
    expect(comma.out[0]).toBe('Linux program found (Meson, GTK 4, SDL 3)')
  })
})

describe('init beside C sources with no build file', () => {
  it('says so, and writes no web project over them', async () => {
    const root = made({ 'src/main.c': C, 'src/Makefile': 'all:\n' })
    const ran = await run(root, {}, 'init')
    expect(ran.code).toBe(1)
    expect(ran.out.join('\n')).toContain('C or C++ sources')
    expect(existsSync(join(root, 'index.html'))).toBe(false)
  })
})
