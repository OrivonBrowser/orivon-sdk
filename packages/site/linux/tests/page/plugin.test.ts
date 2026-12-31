// The site of a Linux program as orivon-sdk makes it: the options it refuses, and what it serves for a program.

import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import plugin, { carried, kindOf, optionsOf } from '../../site.js'
import { gtkData } from '../../serve/gtk.js'
import { AHEAD_FILE, CONFIG } from '../../serve/files.js'
import { startsPrograms, usesGlib, usesVulkan } from '../../serve/needs.js'

/** A module that imports a memory from "env": what a WASIX program looks like to the check. */
const threaded = Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0, 2, 15, 1, 3, 101, 110, 118, 6, 109, 101, 109, 111, 114, 121, 2, 0, 1])
const plain = Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0])

interface Finding { level: string, what: string }

let dir: string
/** The runtime download and the built display, as files that only have to be there. */
const runtime = (): string => join(dir, 'runtime')
const built = (): string => join(dir, 'built')
const put = (path: string, content: string | Uint8Array = 'x'): void => {
  mkdirSync(join(dir, path, '..'), { recursive: true })
  writeFileSync(join(dir, path), content)
}
const given = (options: Record<string, unknown>, more: Record<string, unknown> = {}): any =>
  plugin.setup({ dir, options, address: '/orivon-linux/', limits: {}, runtime: runtime(), built: built(), library: join(dir, 'library'), ...more })
const run = async (options: Record<string, unknown>): Promise<{ setup: any, built: any }> => {
  const setup = given(options)
  return { setup, built: await setup.build() }
}
const problems = (findings: Finding[]): string[] => findings.filter((f) => f.level === 'problem').map((f) => f.what)

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'linux-site-'))
  for (const face of ['Sans', 'SansMono']) for (const style of ['', '-Bold', '-Oblique', '-BoldOblique']) put(`runtime/fonts/DejaVu${face}${style}.ttf`)
  put('runtime/xkb/rules/evdev')
  for (const name of ['compose.dir', 'locale.alias', 'en_US.UTF-8/Compose']) put(`runtime/locale/${name}`)
  for (const name of ['display.js', 'gpu-worker.js', 'sound.js', 'worklet.js']) put(`built/lib/${name}`)
  put('built/lib/runnable.js', 'export const runnable = (bytes) => bytes\n')
  put('built/package.json', '{ "type": "module" }')
  put('library/library.js')
  writeFileSync(join(dir, 'app.wasm'), threaded)
  writeFileSync(join(dir, 'fonts.wasm'), Buffer.concat([threaded.subarray(0, 8), Uint8Array.from([0, 11, 10]), Buffer.from('fonts.conf'), threaded.subarray(8)]))
  writeFileSync(join(dir, 'plain.wasm'), plain)
  writeFileSync(join(dir, 'linux'), 'ELF')
  mkdirSync(join(dir, 'share/icons'), { recursive: true })
  writeFileSync(join(dir, 'share/icons/a b.png'), 'x')
  writeFileSync(join(dir, 'share/.hidden'), 'x')
  symlinkSync(join(dir, 'share'), join(dir, 'share/round'))
  writeFileSync(join(dir, 'keys.wasm'), Buffer.concat([threaded.subarray(0, 8), Uint8Array.from([0, 16, 15]), Buffer.from('XKB_CONFIG_ROOT'), threaded.subarray(8)]))
})

describe('the options', () => {
  it('are refused with a sentence that says what to write', () => {
    const said = (options: Record<string, unknown>): string => problems(optionsOf(options).findings).join(' ')
    // A program the project's build makes is not there yet, which is no fault.
    expect(said({})).toBe('')
    expect(said({ build: false })).toContain('"program": "program/app.wasm"')
    expect(said({ build: { libs: ['gtk9'] } })).toContain('a list of')
    expect(said({ program: 'a.wasm', build: { kind: 'x' } })).toContain('"fork" or "eh"')
    expect(said({ program: 'a.wasm', arg: [] })).toContain('not "arg"')
    expect(said({ program: 'a.wasm', args: 'x' })).toContain('a list of strings')
    expect(said({ program: 'a.wasm', files: 3 })).toContain('the path of a folder')
    expect(said({ program: 'a.wasm' })).toBe('')
  })

  it('name no file outside the project', () => {
    const setup = given({ program: '../x.wasm' })
    expect(problems(setup.findings)[0]).toContain('leads outside')
    expect(problems(given({ program: 'app.wasm', files: '/etc' }).findings)[0]).toContain('leads outside')
  })
})

describe('a program larger than a file of a site may be', () => {
  const sized = (mib: number): Uint8Array => ({ length: mib * 1024 * 1024 }) as Uint8Array
  const most = 64 * 1024 * 1024
  /** A copy a fifth of its size. */
  const zip = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => ({ length: bytes.length / 5 }) as Uint8Array<ArrayBuffer>
  it('is served made ready as its gzip copy alone, and as built only where the copy is too large', () => {
    const [built, ready] = [sized(40), sized(80)]
    expect(carried(ready, built, most, zip)).toMatchObject({ bytes: ready, only: true })
    expect(carried(built, built, most, zip)).toMatchObject({ bytes: built, only: false })
    expect(carried(sized(400), sized(60), most, zip)).toMatchObject({ only: false })
    expect(carried(sized(400), sized(330), most, zip)).toBeUndefined()
  })

  it('is listed for the page with the copy alone', async () => {
    // Zeros compress away: a section of them makes a program past any file, with a copy far below it.
    const limit = 4096
    writeFileSync(join(dir, 'big.wasm'), Uint8Array.from([...threaded, 0, 0x80, 0x40, 1, 122, ...Array<number>(8190).fill(0)]))
    const made = await given({ program: 'big.wasm' }, { address: '/at/', limits: { MAX_ASSET_BYTES: limit } }).build() as { files: Record<string, Uint8Array> }
    expect(made.files['app.wasm']).toBeUndefined()
    const app = JSON.parse(made.files['app.json']!.toString()) as { gzipOnly?: boolean, gzip: string }
    expect(app).toMatchObject({ gzipOnly: true, gzip: '/at/app.wasm.gz' })
    expect(gunzipSync(made.files['app.wasm.gz']!).length).toBeGreaterThan(limit)
  })
})

describe('what is served', () => {
  it('tells fontconfig to leave out the DejaVu Sans of the program host, which the faces it serves hold already', () => {
    expect(CONFIG).toContain('<glob>/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf</glob>')
  })

  it('holds what the build installed beside the folder the block names, whose files come first', async () => {
    put('wad/level.wad', 'wad')
    put('program/share/icons/a b.png', 'built')
    const paths = async (options: Record<string, unknown>): Promise<{ paths: string[], data: string }> => {
      const app = JSON.parse((await run({ program: 'app.wasm', ...options })).built.files['app.json'].toString())
      return { paths: app.files.map((file: { path: string }) => file.path), data: app.env.XDG_DATA_DIRS }
    }
    expect(await paths({ files: 'wad', installed: 'program/share' })).toEqual({ paths: ['/orivon/app/share/icons/a b.png', '/orivon/app/wad/level.wad'], data: '/orivon/app/wad:/orivon/app/share:/usr/local/share:/usr/share' })
    // Of the same name, once; a part of what was installed, that part alone; none installed, none looked for.
    expect((await paths({ files: 'share', installed: 'program/share' })).paths).toEqual(['/orivon/app/share/icons/a b.png'])
    expect((await paths({ files: 'program/share/icons', installed: 'program/share' })).paths).toEqual(['/orivon/app/icons/a b.png'])
    expect((await paths({ files: 'wad', installed: 'gone' })).paths).toEqual(['/orivon/app/wad/level.wad'])
  })

  it('holds what a program among its files reads at its start, as a shell may start it', async () => {
    const app = async (options: Record<string, unknown>): Promise<{ env: Record<string, string>, paths: string[] }> => {
      const said = JSON.parse((await run({ program: 'app.wasm', ...options })).built.files['app.json'].toString())
      return { env: said.env, paths: said.files.map((file: { path: string }) => file.path) }
    }
    const section = (text: string): Buffer => Buffer.from([0, text.length + 1, text.length, ...Buffer.from(text)])
    put('tools/editor.wasm', Buffer.concat([plain, section('GTK_THEME'), section('fonts.conf')]))
    const { env, paths } = await app({ files: 'tools' })
    expect(env.FONTCONFIG_FILE).toBe('/orivon/app/fonts/fonts.conf')
    expect(env.XKB_CONFIG_ROOT).toBe('/orivon/app/xkb')
    expect(paths).toContain('/orivon/app/xkb/rules/evdev')
    // The same of a program the build installed.
    expect((await app({ installed: 'tools' })).env.FONTCONFIG_FILE).toBe('/orivon/app/fonts/fonts.conf')
    expect((await app({ files: 'share' })).env.FONTCONFIG_FILE).toBeUndefined()
  })

  it('holds a program with files under its own path too, the one already served, so that it can start itself by argv[0]', async () => {
    const { built } = await run({ program: 'app.wasm', files: 'share' })
    const app = JSON.parse(built.files['app.json'].toString())
    expect(app.argv0).toBe('/orivon/app/.bin/app')
    expect(app.itself).toBe(built.files['app.wasm'].length)
    const none = JSON.parse((await run({ program: 'app.wasm' })).built.files['app.json'].toString())
    expect(none.argv0).toBe('app')
  })

  const section = (name: string, body: number): number[] => [0, 1 + name.length + body, name.length, ...Buffer.from(name), ...Array<number>(body).fill(7)]
  it('leaves the debug information and the names of a program out', async () => {
    const kept = section('features', 3)
    const names = section('name', 3)
    writeFileSync(join(dir, 'debug.wasm'), Uint8Array.from([...threaded, ...section('.debug_info', 20), ...names, ...kept, ...section('.debug_str', 4)]))
    const { built } = await run({ program: 'debug.wasm' })
    expect([...built.files['app.wasm']]).toEqual([...threaded, ...kept])
  })

  it('finds what a program asks for where the program had names to leave out', async () => {
    const mark = Buffer.from('gtk-theme-name fonts.conf')
    const named = (name: string, body: Buffer): number[] => [0, 1 + name.length + body.length, name.length, ...Buffer.from(name), ...body]
    writeFileSync(join(dir, 'gtkd.wasm'), Uint8Array.from([...threaded, ...named('mark', mark), ...named('name', Buffer.alloc(3))]))
    const { setup, built } = await run({ program: 'gtkd.wasm' })
    expect(setup.manifest.capabilities).toEqual({ fs: {} })
    expect(JSON.parse(built.files['app.json']!.toString()).files.map((file: { path: string }) => file.path)).toContain('/orivon/app/fonts/fonts.conf')
  })

  it('serves a GTK program the keyboard data it compiles its first keymap from', async () => {
    writeFileSync(join(dir, 'gtk.wasm'), Uint8Array.from([...threaded, ...section('features', Buffer.byteLength('GTK_THEME')).slice(0, -9), ...Buffer.from('GTK_THEME')]))
    const { setup, built } = await run({ program: 'gtk.wasm' })
    expect(setup.manifest).toMatchObject({ capabilities: { fs: {} } })
    expect(JSON.parse(built.files['app.json']!.toString()).files.map((file: { path: string }) => file.path)).toContain('/orivon/app/xkb/rules/evdev')
    expect(JSON.parse(built.files['app.json']!.toString()).env.XKB_CONFIG_ROOT).toBe('/orivon/app/xkb')
  })

  it('serves a program that composes keys the Compose tables', async () => {
    writeFileSync(join(dir, 'compose.wasm'), Uint8Array.from([...threaded, ...section('features', Buffer.byteLength('XCOMPOSEFILE')).slice(0, -12), ...Buffer.from('XCOMPOSEFILE')]))
    const { setup, built } = await run({ program: 'compose.wasm' })
    expect(setup.manifest).toMatchObject({ capabilities: { fs: {} } })
    const app = JSON.parse(built.files['app.json']!.toString())
    expect(app.files.map((file: { path: string }) => file.path)).toContain('/orivon/app/locale/en_US.UTF-8/Compose')
    expect(app.env.XLOCALEDIR).toBe('/orivon/app/locale')
  })

  it('is the program and an app.json, the page isolated and no capability asked', async () => {
    const { setup, built } = await run({ program: 'app.wasm', args: ['-v'] })
    expect(setup.manifest).toEqual({ crossOriginIsolated: true })
    expect(Object.keys(built.files).sort()).toContain('app.wasm')
    const app = JSON.parse(built.files['app.json'].toString())
    expect(app).toMatchObject({ program: '/orivon-linux/app.wasm', args: ['-v'], argv0: 'app', cwd: '/orivon/app', files: [] })
  })

  it('serves the program without debug information and names, with a gzip copy of what it serves', async () => {
    const section = (name: string): Buffer => Buffer.from([0, name.length + 3, name.length, ...Buffer.from(name), 1, 2])
    writeFileSync(join(dir, 'debug.wasm'), Buffer.concat([threaded, section('.debug_info'), section('name'), section('kept')]))
    const { built } = await run({ program: 'debug.wasm' })
    const served = Buffer.from(built.files['app.wasm'])
    expect(WebAssembly.Module.customSections(new WebAssembly.Module(served), '.debug_info')).toHaveLength(0)
    expect(WebAssembly.Module.customSections(new WebAssembly.Module(served), 'name')).toHaveLength(0)
    expect(WebAssembly.Module.customSections(new WebAssembly.Module(served), 'kept')).toHaveLength(1)
    expect(gunzipSync(built.files['app.wasm.gz']).equals(served)).toBe(true)
    const app = JSON.parse(built.files['app.json'].toString())
    expect(app.gzip).toBe('/orivon-linux/app.wasm.gz')
    expect(app.sha256).toBe(createHash('sha256').update(served).digest('hex'))
  })

  it('carries the files under the program\'s folder, without hidden ones or a link to a folder', async () => {
    const { setup, built } = await run({ program: 'app.wasm', files: 'share' })
    expect(setup.manifest.capabilities).toEqual({ fs: {} })
    const app = JSON.parse(built.files['app.json'].toString())
    const sum = createHash('sha256').update('x').digest('hex')
    expect(app.files).toEqual([{ path: '/orivon/app/share/icons/a b.png', url: `/orivon-linux/data/${sum}`, sha256: sum, size: 1, mtime: Date.UTC(2020, 0, 1) }])
    expect(Object.keys(built.files)).toContain(`data/${sum}`)
    expect(app.ahead).toBeUndefined()
    expect(app.env.XDG_DATA_DIRS).toMatch(/^\/orivon\/app\/share:/)
    expect(built.findings.find((f: Finding) => f.level === 'warning').what).toContain('2 files')
  })

  it('serves GTK what it starts with, where the package holds it, and says so where it does not', async () => {
    const mark = Buffer.from('gtk-theme-name')
    writeFileSync(join(dir, 'gtk2.wasm'), Buffer.concat([threaded.subarray(0, 8), Uint8Array.from([0, mark.length + 1, mark.length]), mark, threaded.subarray(8)]))
    const { setup, built } = await run({ program: 'gtk2.wasm' })
    expect(setup.manifest).toEqual({ crossOriginIsolated: true, capabilities: { fs: {} } })
    expect(built.findings.map((f: Finding) => f.what).join(' ')).toContain('GTK settings and icons')

    const data = join(dir, 'gtk-data')
    mkdirSync(join(data, 'share/glib-2.0/schemas'), { recursive: true })
    writeFileSync(join(data, 'share/glib-2.0/schemas/gschemas.compiled'), 'x')
    const found = gtkData('/orivon/app/share:/usr/local/share:/usr/share', data)
    expect([...found!.files.keys()]).toEqual(['share/glib-2.0/schemas/gschemas.compiled'])
    expect(found!.env).toMatchObject({ XDG_DATA_DIRS: '/orivon/app/share:/orivon/app/gtk/share:/usr/local/share:/usr/share' })
    expect(gtkData(undefined, join(dir, 'nothing'))).toBeUndefined()
  })

  it('names the keyboard data to libxkbcommon where the folder carries it', async () => {
    mkdirSync(join(dir, 'kb/X11/xkb/rules'), { recursive: true })
    writeFileSync(join(dir, 'kb/X11/xkb/rules/evdev'), 'x')
    const app = JSON.parse((await run({ program: 'app.wasm', files: 'kb' })).built.files['app.json'].toString())
    expect(app.env.XKB_CONFIG_ROOT).toBe('/orivon/app/kb/X11/xkb')
  })

  it('cuts a large file into pieces named by their sums, and fetches ahead what the list names', async () => {
    mkdirSync(join(dir, 'big'))
    writeFileSync(join(dir, 'big/data.bin'), Buffer.alloc(9 * 1024 * 1024, 7))
    writeFileSync(join(dir, 'big/run.sh'), '#!/bin/sh\n')
    writeFileSync(join(dir, AHEAD_FILE), '/orivon/app/big/data.bin#1\n/orivon/app/gone\n\n/orivon/app/big/run.sh\n/orivon/app/big/run.sh\n')
    const { built } = await run({ program: 'app.wasm', files: 'big' })
    const app = JSON.parse(built.files['app.json'].toString())
    const data = app.files.find((file: { path: string }) => file.path.endsWith('data.bin'))
    expect(data).toMatchObject({ size: 9 * 1024 * 1024, pieces: { size: 4 * 1024 * 1024 } })
    expect(data.url).toBeUndefined()
    expect(data.pieces.parts).toHaveLength(3)
    for (const part of data.pieces.parts) expect(createHash('sha256').update(built.files[part.url.replace('/orivon-linux/', '')]).digest('hex')).toBe(part.sha256)
    expect(app.files.find((file: { path: string }) => file.path.endsWith('run.sh')).executable).toBe(true)
    expect(app.ahead).toEqual(['/orivon/app/big/data.bin#1', '/orivon/app/big/run.sh'])
    rmSync(join(dir, AHEAD_FILE))
  })

  it('serves fonts to a program that holds fontconfig', async () => {
    const { setup, built } = await run({ program: 'fonts.wasm' })
    expect(setup.manifest.capabilities).toEqual({ fs: {} })
    const { files } = JSON.parse(built.files['app.json'].toString())
    expect(files.map((file: { path: string }) => file.path)).toContain('/orivon/app/usr/share/fonts/DejaVuSansMono.ttf')
    expect(JSON.parse(built.files['app.json'].toString()).env.FONTCONFIG_FILE).toBe('/orivon/app/fonts/fonts.conf')
  })

  it('serves the data folder a program that holds libxkbcommon wants', async () => {
    const { setup, built } = await run({ program: 'keys.wasm' })
    expect(setup.manifest.capabilities).toEqual({ fs: {} })
    const app = JSON.parse(built.files['app.json'].toString())
    expect(app.files.map((file: { path: string }) => file.path)).toEqual(['/orivon/app/usr/share/X11/xkb/README'])
  })

  it('runs a program that speaks X11 alone through xsession, with the X server beside it', async () => {
    const x11 = join(runtime(), 'x11')
    mkdirSync(join(x11, 'bin'), { recursive: true })
    for (const name of ['Xwayland', 'xsession']) writeFileSync(join(x11, 'bin', name), threaded)
    const named = (text: string): Buffer => Buffer.concat([threaded.subarray(0, 8), Uint8Array.from([0, text.length + 1, 0]), Buffer.from(text), threaded.subarray(8)])
    writeFileSync(join(dir, 'x.wasm'), named('/tmp/.X11-unix'))
    writeFileSync(join(dir, 'both.wasm'), named('/tmp/.X11-unix WAYLAND_DISPLAY'))
    const build = async (program: string): Promise<any> => await given({ program, args: ['-v'] }).build()
    const built = await build('x.wasm')
    const app = JSON.parse(built.files['app.json'].toString())
    expect(app).toMatchObject({ argv0: 'xsession', args: ['/orivon/app/x11/program/x', '-v'] })
    expect(app.env.ORIVON_XWAYLAND).toBe('/orivon/app/x11/bin/Xwayland')
    expect(app.files.map((file: { path: string }) => file.path)).toContain('/orivon/app/x11/bin/Xwayland')
    expect(Object.keys((await build('both.wasm')).files)).not.toContain('x11/bin/Xwayland')
  })

  it('refuses what is no program of this kind', async () => {
    expect(kindOf(plain)).toBe('wasi')
    expect(kindOf(threaded)).toBe('wasix')
    expect(problems((await run({ program: 'linux' })).built.findings)[0]).toContain('not a WebAssembly program')
    expect(problems((await run({ program: 'plain.wasm' })).built.findings)[0]).toContain('plain WASI')
    expect(problems((await run({ program: 'no.wasm' })).built.findings)[0]).toContain('build the program first')
    expect(problems((await run({ program: 'app.wasm', files: 'none' })).built.findings)[0]).toContain('not a folder')
  })
})

describe('what a program can ask for', () => {
  const imports = (...names: string[]): Uint8Array => {
    const text = (s: string): number[] => [s.length, ...Buffer.from(s)]
    const section = (id: number, body: number[]): number[] => [id, body.length, ...body]
    const listed = names.flatMap((name) => [...text('wasix_32v1'), ...text(name), 0, 0])
    return Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0, ...section(1, [1, 0x60, 0, 0]), ...section(2, [names.length, ...listed])])
  }

  it('starts other programs only where it imports a spawn or an exec', () => {
    expect(startsPrograms(imports('proc_fork', 'proc_exit2'))).toBe(false)
    expect(startsPrograms(imports('proc_exec4'))).toBe(true)
    expect(startsPrograms(imports('proc_spawn3'))).toBe(true)
    expect(startsPrograms(Uint8Array.of(1, 2))).toBe(true)
  })

  it('names Vulkan only where the driver is linked in', () => {
    expect(usesVulkan(Buffer.from('x orivon vulkan: y'))).toBe(true)
    expect(usesVulkan(Buffer.from('plain'))).toBe(false)
    expect(usesGlib(Buffer.from('x GLib-GObject y'))).toBe(true)
    expect(usesGlib(Buffer.from('plain'))).toBe(false)
  })
})

describe('the microphone', () => {
  const wants = (name: string, words: string, options: Record<string, unknown> = {}): unknown => {
    writeFileSync(join(dir, name), Buffer.concat([threaded.subarray(0, 8), Uint8Array.from([0, words.length + 1, 0]), Buffer.from(words), threaded.subarray(8)]))
    return given({ program: name, ...options }).manifest.capabilities?.media
  }
  it('is asked for where the program records or the block says so, and not else', () => {
    expect(wants('mute.wasm', 'pa_stream_write')).toBeUndefined()
    expect(wants('simple.wasm', 'pa_simple_read')).toEqual({ microphone: true })
    expect(wants('alsa.wasm', 'snd_pcm_readi')).toEqual({ microphone: true })
    expect(wants('sdl.wasm', 'SDL_Init pa_stream_connect_record')).toBeUndefined()
    expect(wants('told.wasm', 'SDL_Init', { microphone: true })).toEqual({ microphone: true })
  })
})

describe('the microphone', () => {
  const wants = (name: string, holds: string, options: Record<string, unknown> = {}): unknown => {
    writeFileSync(join(dir, name), Buffer.concat([threaded.subarray(0, 8), Uint8Array.from([0, holds.length + 1, 0]), Buffer.from(holds), threaded.subarray(8)]))
    return given({ program: name, ...options }).manifest.capabilities?.media
  }
  it('is asked for where the program records or the block says so, and not else', () => {
    expect(wants('mute.wasm', 'pa_stream_write')).toBeUndefined()
    expect(wants('simple.wasm', 'pa_simple_read')).toEqual({ microphone: true })
    expect(wants('alsa.wasm', 'snd_pcm_readi')).toEqual({ microphone: true })
    expect(wants('sdl.wasm', 'SDL_Init pa_stream_connect_record')).toBeUndefined()
    expect(wants('told.wasm', 'SDL_Init', { microphone: true })).toEqual({ microphone: true })
  })
})

describe('a program that starts an X11 program among its files', () => {
  const name = (text: string): number[] => [text.length, ...Buffer.from(text)]
  /** A module that imports the one function a program starts another with. */
  const spawner = (): Buffer => {
    const body = [1, ...name('wasix_32v1'), ...name('proc_spawn'), 0, 0]
    return Buffer.from([...plain, 2, body.length, ...body])
  }
  const site = async (program: Uint8Array): Promise<string> => {
    put('shell.wasm', program)
    put('xprograms/xterm.wasm', Buffer.concat([plain, Buffer.from([0, 16, 0]), Buffer.from('/tmp/.X11-unix/')]))
    for (const file of ['bin/Xwayland', 'bin/xsession']) put(`runtime/x11/${file}`)
    const { built: made } = await run({ program: 'shell.wasm', files: 'xprograms' })
    return Buffer.from(made.files['app.json']).toString()
  }
  it('is run by xsession, which gives it a DISPLAY', async () => {
    expect(await site(spawner())).toContain('"argv0":"xsession"')
  })
  it('is run as it is where it can start nothing', async () => {
    expect(await site(threaded)).not.toContain('xsession')
  })
})
