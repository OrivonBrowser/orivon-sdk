// A terminal project: what `orivon.json` may say of it, the manifest the SDK makes of it, and what `build` writes.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NO_DETECTION, composeManifest, detectionOf } from '../src/manifest/compose.ts'
import { loadProject, makingOf, parseProjectText } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { ENV, treeOf } from './build-support.ts'
import { run } from './bundle-support.ts'
import { terminalFile, terminalProject, withTerminal } from './terminal-support.ts'

const block = { run: 'bin.mjs', with: 'bare' }
const said = (file: object): string => parseProjectText(JSON.stringify(file)).findings.map((one) => one.what).join(' ')

describe('the terminal block of orivon.json', () => {
  it('reads with its defaults, and writes to dist-orivon', () => {
    const { settings, findings } = parseProjectText(JSON.stringify({ terminal: block }))
    expect(findings).toEqual([])
    expect(settings?.terminal).toEqual({ ...block, kind: 'command', args: [], env: {}, files: [] })
    expect(settings?.out).toBe('dist-orivon')
  })

  it.each([
    [{ terminal: { with: 'bare' } }, 'terminal.run'],
    [{ terminal: { run: 'a.js' } }, 'terminal.with'],
    [{ terminal: { ...block, kind: 'daemon' } }, 'terminal.kind must be "command", "screen" or "service"'],
    [{ terminal: { ...block, port: 8123 } }, 'port'],
    [{ terminal: { ...block, run: '../a.js' } }, 'terminal.run'],
    [{ terminal: { ...block, files: ['.'] } }, 'terminal.files[0]'],
    [{ terminal: { ...block, env: { A: 1 } } }, 'terminal.env'],
    [{ terminal: { ...block, args: 'x' } }, 'terminal.args'],
    [{ terminal: 'bin.mjs' }, 'terminal']
  ])('refuses %j', (file, named) => {
    expect(said(file)).toContain(named)
  })

  it.each(['electron', 'server', 'framework', 'site', 'build', 'start', 'linux'])('is never beside %s', (key) => {
    const other = { electron: { main: 'm.js', page: 'i.html' }, server: { run: 'a.js', with: 'bare', port: 8123 }, framework: 'html', site: 'site', build: { command: 'x', output: 'o' }, start: { command: 'x', url: 'http://127.0.0.1:3000' }, linux: {} }[key]
    expect(said({ terminal: block, [key]: other })).toMatch(/never both|"linux"/)
  })

  it('asks for files and for nothing its code is read for', async () => {
    const project = loadProject(terminalProject({ 'orivon.json': terminalFile() })).project as Project
    expect(makingOf(project)).toEqual({ maker: 'server' })
    expect(await detectionOf(project)).toEqual(NO_DETECTION)
    expect(composeManifest(project, NO_DETECTION).manifest.capabilities).toEqual({ fs: {} })
  })
})

describe('build of a terminal project', { timeout: 240_000 }, () => {
  it('writes the page with its terminal, the plugin starter and the files, and nothing into the project', async () => {
    const dir = withTerminal(terminalProject({ 'orivon.json': terminalFile({}, { files: ['words'] }), 'words/en.txt': 'hello' }))
    const before = treeOf(dir).filter((path) => !path.startsWith('node_modules/'))
    const ran = await run(dir, ENV, 'build')
    expect(ran.out.filter((line) => line.startsWith('problem'))).toEqual([])
    expect(ran.code).toBe(0)
    expect(ran.out.join('\n')).toContain('copied 1 file the program reads into orivon-server/')
    const out = join(dir, 'dist-orivon')
    expect(treeOf(out)).toContain('orivon-server/words/en.txt')
    const page = readFileSync(join(out, 'index.html'), 'utf8')
    expect(page).toContain('data-kind="command"')
    expect(page).toContain('<label id="name" for="line">notes-cli</label>')
    expect(readFileSync(join(out, 'launcher.css'), 'utf8')).toMatch(/\.xterm[\s\S]*#terminal/)
    const script = readFileSync(join(out, readdirSync(out).find((name) => /^launcher\..+\.js$/.test(name)) as string), 'utf8')
    expect(script).toContain('stand-in-program')
    expect(script).toContain('--no-updates')
    expect(script).toContain('/orivon/app/words/en.txt')
    expect(script).toContain('xterm')
    expect(treeOf(dir).filter((path) => !/^(?:node_modules|\.orivon|dist-orivon)\//.test(path))).toEqual(before.sort())
    expect((await run(dir, ENV, 'check')).code).toBe(0)
  })

  it.each(['build', 'check', 'start'])('%s names the command that installs the plugin when none gives a terminal, an older one among them', async (command) => {
    for (const dir of [terminalProject({ 'orivon.json': terminalFile() }), withTerminal(terminalProject({ 'orivon.json': terminalFile() }), 'servers')]) {
      const ran = await run(dir, ENV, command)
      expect(ran.code).toBe(1)
      expect(ran.out.join('\n')).toContain(words.terminalNoRunner('bare'))
    }
  })
})
