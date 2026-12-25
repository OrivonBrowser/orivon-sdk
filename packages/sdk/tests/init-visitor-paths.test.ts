// Every path of `init` that writes or completes orivon.json writes what the visitor page shows of the project: a new project from a template, a
// new Web3site from a framework template, a project of a framework it knows, a folder of pages, an Electron app and `--desktop`. A template of
// an integration, which shows no visitor page, gets none of it.
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { visitorBytes, visitorSettingsOf, visitorTags } from '../src/bundle/visitor.ts'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { gateOf, loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

const TREES = fileURLToPath(new URL('./fixtures/frameworks/', import.meta.url))
const LINE = 'To open it you need a browser that supports its advanced capabilities.'
const PICTURES = { icon: '.orivon/visitor-page/icon.svg', background: '.orivon/visitor-page/background.svg' }

/** `init` with `argv` in `cwd`, a stand-in npm first on the PATH so that no install runs. */
async function init (cwd: string, argv: string[] = []): Promise<{ code: number, out: string[] }> {
  const bin = temporary()
  writeFileSync(join(bin, 'npm'), '#!/bin/sh\necho "npm: added 0 packages"\n')
  chmodSync(join(bin, 'npm'), 0o755)
  const out: string[] = []
  const io: Io = { cwd, env: { PATH: `${bin}:${dirname(process.execPath)}` }, out: (line) => out.push(line), err: (line) => out.push(line) }
  return { code: await main(['init', ...argv], io), out }
}

const json = (root: string, file: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, unknown>
const gateIn = (root: string): unknown => json(root, 'orivon.json')['gate']
const copyOf = (name: string): string => {
  const root = temporary()
  cpSync(join(TREES, name), root, { recursive: true })
  return root
}
const defaultsThere = (root: string): boolean => readFileSync(join(root, PICTURES.icon)).equals(visitorBytes('default-icon.svg')) && readFileSync(join(root, PICTURES.background)).equals(visitorBytes('default-background.svg'))

describe('init of a new project from a template', () => {
  it('writes the four for the site template, copies the pictures beside its visitor page, whose tag carries them, and check says nothing of it', async () => {
    const root = join(temporary(), 'notes')
    const ran = await init(temporary(), [root, '--template', 'site', '--yes'])
    expect(ran.code).toBe(0)
    expect(gateIn(root)).toEqual({ title: 'My site', description: 'Notes kept in the private storage of this site.', ...PICTURES })
    expect(defaultsThere(root)).toBe(true)
    for (const [file, from] of [['site-icon.svg', PICTURES.icon], ['site-background.svg', PICTURES.background]]) expect(readFileSync(join(root, 'site/orivon-gate', file as string)).equals(readFileSync(join(root, from as string))), file).toBe(true)
    expect(readFileSync(join(root, 'site/index.html'), 'utf8')).toContain('<script src="orivon-gate/gate.js" data-title="My site" data-description="Notes kept in the private storage of this site." data-icon="site-icon.svg" data-background="site-background.svg"></script>')
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toContain('.orivon/*\n!.orivon/visitor-page/\n')
    const checked: string[] = []
    expect(await main(['check'], { cwd: root, env: {}, out: (line) => checked.push(line), err: () => undefined })).toBe(0)
    expect(checked.filter((line) => line.includes('visitor page'))).toEqual([])
  })

  it('writes none of it for a template of an integration, which shows no visitor page', async () => {
    const root = join(temporary(), 'cat')
    expect((await init(temporary(), [root, '--template', 'catalogue', '--yes'])).code).toBe(0)
    expect(gateIn(root)).toBeUndefined()
    expect(existsSync(join(root, '.orivon/visitor-page'))).toBe(false)
  })
})

describe('init of a new Web3site from a framework template', () => {
  it('writes the four, titled by the package name since the template\'s title is its own, and the pictures', async () => {
    const root = join(temporary(), 'acme-shop')
    mkdirSync(root)
    const ran = await init(root, ['--framework', 'react', '--lang', 'ts', '--yes'])
    expect(ran.code).toBe(0)
    expect(json(root, 'orivon.json')).toEqual({ framework: 'react', gate: { title: 'acme-shop', description: LINE, ...PICTURES } })
    expect(defaultsThere(root)).toBe(true)
    expect(ran.out).toContain(words.initVisitorInvite(['title', 'description', 'icon', 'background'], '.orivon/visitor-page', false))
  })

  it('writes them before the desktop shell, whose block follows them', async () => {
    const root = join(temporary(), 'acme-desk')
    mkdirSync(root)
    expect((await init(root, ['--desktop', '--framework', 'react', '--lang', 'ts', '--yes'])).code).toBe(0)
    expect(Object.keys(json(root, 'orivon.json'))).toEqual(['framework', 'gate', 'electron'])
  })
})

describe('init in a project it finds', () => {
  it('writes the four beside the framework of a Vite project, with its own icon, and keeps the pictures in git', async () => {
    const root = copyOf('vite')
    writeFileSync(join(root, '.gitignore'), 'node_modules\n')
    mkdirSync(join(root, 'public'), { recursive: true })
    writeFileSync(join(root, 'public/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>\n')
    expect((await init(root)).code).toBe(0)
    expect(gateIn(root)).toMatchObject({ icon: '.orivon/visitor-page/icon.svg', background: PICTURES.background })
    expect(readFileSync(join(root, '.orivon/visitor-page/icon.svg'), 'utf8')).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>\n')
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toBe('node_modules\ndist/\n.orivon/*\n!.orivon/visitor-page/\n')
    expect(loadProject(root).findings).toEqual([])
  })

  it('copies the pictures beside the seven files of a folder of pages, and prints the tags with the four', async () => {
    const root = copyOf('plain')
    const ran = await init(root)
    expect(ran.code).toBe(0)
    const project = loadProject(root).project as Project
    for (const name of ['site-icon.svg', 'site-background.svg']) expect(existsSync(join(root, 'public/orivon-gate', name)), name).toBe(true)
    const tags = visitorTags('', visitorSettingsOf(gateOf(project.settings), false))
    expect(tags).toContain(' data-icon="site-icon.svg" data-background="site-background.svg"')
    expect(ran.out).toEqual(expect.arrayContaining(words.initVisitorTags('public', tags)))
  })

  it('writes them beside the electron block of an Electron app', async () => {
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'notes-app', main: 'main.js', devDependencies: { electron: '39.0.0' } }))
    writeFileSync(join(root, 'main.js'), "const { app, BrowserWindow } = require('electron')\napp.whenReady().then(() => new BrowserWindow().loadFile('index.html'))\n")
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>Notes</title>\n')
    await init(root)
    expect(Object.keys(json(root, 'orivon.json'))).toEqual(['electron', 'gate'])
    expect(gateIn(root)).toMatchObject({ title: 'Notes' })
  })

  it('completes a Web3site written before, when --desktop adds the shell to it', async () => {
    const root = join(temporary(), 'older')
    mkdirSync(root)
    await init(root, ['--framework', 'react', '--lang', 'ts', '--yes'])
    writeFileSync(join(root, 'orivon.json'), '{\n  "framework": "react"\n}\n')
    expect((await init(root, ['--desktop', '--yes'])).code).toBe(0)
    expect(json(root, 'orivon.json')).toMatchObject({ framework: 'react', gate: { title: 'older', ...PICTURES } })
  })
})
