// Anybody can read a site, so a file that may be private is not packed because the code reads it: a file git ignores that the
// app's build did not write, a file named for settings, secrets or a key, one that holds a token, and one only an app that is
// not packaged reads. Each is a warning that names it. A `package.json` is packed as a copy of what an installed app has.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join, win32 } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { autoFiles, composedFor } from '../src/electron/auto-files.ts'
import type { AutoFiles } from '../src/electron/auto-files.ts'
import { RESOURCES, withinProject } from '../src/electron/file-reads.ts'
import { packFiles } from '../src/electron/files-pack.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const lines = (...rows: string[]): string => `${rows.join('\n')}\n`
const NODE = ["const fs = require('node:fs')", "const path = require('node:path')", "const { app } = require('electron')"]
const readsAll = (...names: string[]): string[] => names.map((name) => `fs.readFileSync(path.join(__dirname, '${name}'))`)
const appOf = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, pkg: object = {}): Project => projectOf({
  'package.json': JSON.stringify({ name: 'reads', version: '1.0.0', main: 'main.js', devDependencies: { electron: '43.4.0' }, ...pkg }),
  'index.html': '<!doctype html>\n<title>App</title>\n',
  'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', ...electron } }),
  ...files
})
const auto = async (project: Project): Promise<AutoFiles> => autoFiles(project, project.settings.electron as ElectronSettings, await composedFor(project))
const packed = (found: AutoFiles): string[] => found.paths.filter((path) => path !== 'package.json')
const why = (found: AutoFiles): Record<string, string> => Object.fromEntries(found.findings.flatMap((finding) => {
  const name = /^reads "([^"]+)", which orivon-sdk does not pack/.exec(finding.what)?.[1]
  return name === undefined ? [] : [[name, finding.what]]
}))
const stays = (found: AutoFiles, expected: Readonly<Record<string, string>>): void => {
  for (const [name, reason] of Object.entries(expected)) expect(why(found)[name], name).toBe(words.electronReadPrivate(name, reason))
}
const gitInit = (dir: string): void => { expect(spawnSync('git', ['init', '-q'], { cwd: dir }).status).toBe(0) }

describe('what may be private', () => {
  it('leaves out settings and keys by their names, and a token by what is written', async () => {
    const names = ['config.env', 'env.local', 'credentials.json', 'config/local.json', 'secrets/a.json', 'id_rsa_backup', 'cert.pfx', 'users.sqlite', 'electron-builder.yml', 'api.json']
    const files = Object.fromEntries(names.map((name) => [name, 'x']))
    files['api.json'] = JSON.stringify({ apiKey: `abc123${'def456'}ghi` })
    const found = await auto(appOf({ ...files, 'en.json': '{"password":"Password"}', 'main.js': lines(...NODE, ...readsAll(...names, 'en.json')) }))
    expect(packed(found)).toEqual(['en.json'])
    stays(found, { 'config.env': 'settings', 'env.local': 'settings', 'credentials.json': 'settings', 'config/local.json': 'settings', 'secrets/a.json': 'settings', id_rsa_backup: 'key', 'cert.pfx': 'key', 'users.sqlite': 'data', 'electron-builder.yml': 'settings', 'api.json': 'secret' })
  })

  it('names what it leaves out of a folder the code lists', async () => {
    const found = await auto(appOf({ 'main.js': lines(...NODE, "fs.readdirSync(path.join(__dirname, 'data'))"), 'data/a.json': '{}', 'data/server.key': 'x', 'data/prod.env': 'A=1' }))
    expect(packed(found)).toEqual(['data/a.json'])
    stays(found, { 'data/server.key': 'key', 'data/prod.env': 'settings' })
  })

  it('leaves out a file git ignores, unless the build of the app wrote it', async () => {
    const files = { 'main.js': lines(...NODE, ...readsAll('mine.json', 'dist/made.js', 'src/mine.js', 'kept.json')), 'mine.json': '{}', 'dist/made.js': '1', 'src/mine.js': '1', 'kept.json': '{}', '.gitignore': 'mine.json\ndist/\nmine.js\n' }
    const project = appOf(files, { build: 'true' }, { main: 'dist/main.js' })
    mkdirSync(join(project.dir, 'src'), { recursive: true })
    gitInit(project.dir)
    // The page's folder is the project's own, and the main's is the build's; a path is from the built main's folder.
    const main = lines(...NODE, ...readsAll('../mine.json', 'made.js', '../src/mine.js', '../kept.json'))
    const built = appOf({ ...files, 'main.js': main }, { build: 'true' }, { main: 'dist/main.js' })
    gitInit(built.dir)
    const found = await auto(built)
    expect(packed(found)).toEqual(['dist/made.js', 'kept.json'])
    stays(found, { 'mine.json': 'ignored', 'src/mine.js': 'ignored' })
    // With no build of its own, nothing git ignores was written by it.
    const plain = appOf(files)
    gitInit(plain.dir)
    stays(await auto(plain), { 'mine.json': 'ignored', 'dist/made.js': 'ignored', 'src/mine.js': 'ignored' })
  })

  it('leaves out what only an app that is not packaged reads', async () => {
    const main = lines(
      ...NODE,
      'const isDev = !app.isPackaged',
      "if (!app.isPackaged) fs.readFileSync(path.join(__dirname, 'a.json'))",
      "if (isDev) { fs.readFileSync(path.join(__dirname, 'b.json')) }",
      "app.isPackaged || fs.readFileSync(path.join(__dirname, 'c.json'))",
      "function d () { if (app.isPackaged) return; fs.readFileSync(path.join(__dirname, 'd.json')) }",
      "if (isDev) fs.readFileSync(path.join(__dirname, 'both.json'))",
      "fs.readFileSync(path.join(__dirname, 'both.json'))",
      "fs.readFileSync(path.join(__dirname, app.isPackaged ? 'prod.json' : 'dev.json'))"
    )
    const names = ['a.json', 'b.json', 'c.json', 'd.json', 'both.json', 'prod.json', 'dev.json']
    const found = await auto(appOf({ ...Object.fromEntries(names.map((name) => [name, '{}'])), 'main.js': main }))
    expect(packed(found)).toEqual(['both.json', 'prod.json'])
    stays(found, { 'a.json': 'unpackaged', 'b.json': 'unpackaged', 'c.json': 'unpackaged', 'd.json': 'unpackaged' })
  })
})

describe('the copy of package.json', () => {
  const PKG = {
    description: 'Reads',
    repository: { type: 'git', url: `https://user:${'hunter'}2@example.org/a.git` },
    scripts: { release: 'publish --token abc' },
    build: { appId: 'org.example.reads', win: { certificatePassword: 'hunter2' }, publish: { provider: 'github', token: 'hunter2' } },
    channel: 'beta',
    flags: { fast: true }
  }
  const MAIN = lines(
    ...NODE,
    "const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'))",
    'console.log(pkg.channel, pkg.build.appId)',
    "const { flags } = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json')))"
  )

  it('holds what an installed app has and what the code reads by name, and says what it left out', async () => {
    const project = appOf({ 'main.js': MAIN }, {}, PKG)
    const out = join(project.dir, 'out')
    mkdirSync(out)
    const done = packFiles(project, out, undefined, await auto(project))
    const parts = readdirSync(join(out, 'orivon-electron')).filter((name) => name.endsWith('.bin'))
    const copy = JSON.parse(readFileSync(join(out, 'orivon-electron', parts[0] as string), 'utf8')) as Record<string, unknown>
    expect(copy).toEqual({
      name: 'reads', version: '1.0.0', main: 'main.js', description: 'Reads', repository: { type: 'git', url: 'https://example.org/a.git' },
      build: { appId: 'org.example.reads', win: {}, publish: { provider: 'github' } }, channel: 'beta', flags: { fast: true }
    })
    expect(done.findings.map((finding) => words.findingLine(finding))).toContain(words.findingLine({ level: 'hint', file: 'package.json', what: words.electronPackageCopied(['devDependencies', 'scripts']) }))
  })

  it('leaves out a member the code does not read', async () => {
    const found = await auto(appOf({ 'main.js': lines(...NODE) + "fs.readFileSync(path.join(__dirname, 'package.json'))\n" }, {}, PKG))
    expect(JSON.parse(found.copies?.['package.json'] ?? '')).not.toHaveProperty('build')
    expect(found.copies?.['package.json']).not.toContain('hunter2')
  })

  it('is judged by what the copy holds, and not by what the file does', async () => {
    const token = `ghp_${'a1B2c3D4e5'.repeat(4)}`
    const reads = lines(...NODE) + "fs.readFileSync(path.join(__dirname, 'package.json'))\n"
    const cleaned = await auto(appOf({ 'main.js': reads }, {}, { publish: { token }, apiKey: token }))
    expect(cleaned.paths).toEqual(['package.json'])
    expect(why(cleaned)).toEqual({})
    const kept = await auto(appOf({ 'main.js': reads }, {}, { description: token }))
    expect(kept.paths).toEqual([])
    stays(kept, { 'package.json': 'secret' })
  })
})

describe('a read on Windows', () => {
  it('stands for a file of the project by its full path, drive and backslashes included', () => {
    const dir = 'C:\\work\\app'
    expect(withinProject(dir, 'C:\\work\\app\\data\\map.json', win32)).toBe('data/map.json')
    expect(withinProject(dir, win32.join(RESOURCES, 'app', 'notes.txt'), win32)).toBe('notes.txt')
    expect(withinProject(dir, 'C:\\work\\other.json', win32)).toBeUndefined()
    expect(withinProject(dir, 'D:\\app\\x', win32)).toBeUndefined()
    expect(withinProject(dir, 'data\\map.json', win32)).toBeUndefined()
  })
})
