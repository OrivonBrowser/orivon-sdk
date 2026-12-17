// The `name` `init` writes into the package.json of a project that has none: a new project's, and the one `init --desktop` finds
// without. It is the folder's name as npm takes it (`packageNameFor`), so the folder Electron keeps for the desktop app is the app's
// own and not the `Electron` every Electron app without a name shares, and the id of a site built from the project is still the one
// its folder gave. The install runs a stand-in package manager put first on the PATH.
import { builtinModules } from 'node:module'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { FALLBACK_NAME, packageFields, packageNameFor } from '../src/site-project.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

const SHELL = ['main.cjs', 'vite.desktop.config.ts']
const SHELL_KEYS = ['main', 'scripts.desktop', 'scripts.desktop:build', 'scripts.desktop:dev', 'dependencies.@electron/remote', 'devDependencies.electron']

interface Result {
  code: number
  out: string[]
  err: string[]
}

/** `init` with `argv` in `cwd`, whose install is a package manager that installs nothing. */
async function init (cwd: string, argv: string[] = ['--yes']): Promise<Result> {
  const out: string[] = []
  const err: string[] = []
  const bin = temporary()
  for (const name of ['npm', 'pnpm', 'yarn', 'bun']) {
    writeFileSync(join(bin, name), '#!/bin/sh\nexit 0\n')
    chmodSync(join(bin, name), 0o755)
  }
  const io: Io = { cwd, env: { PATH: `${bin}:${dirname(process.execPath)}` }, out: (line) => out.push(line), err: (line) => err.push(line) }
  const code = await main(['init', ...argv], io)
  return { code, out, err }
}

/** A new folder with the name `name`, which holds nothing. */
function folderNamed (name: string): string {
  const folder = join(temporary(), name)
  mkdirSync(folder)
  return folder
}

function snapshot (root: string, at = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(join(root, at))) {
    const path = at === '' ? entry : `${at}/${entry}`
    if (statSync(join(root, path)).isDirectory()) Object.assign(found, snapshot(root, path))
    else found[path] = readFileSync(join(root, path), 'utf8')
  }
  return found
}

const pkgOf = (root: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>

/** What npm takes as the name of a new package, as far as a name made of these characters goes: its own check refuses a capital, a character outside these, a name that starts with a hyphen, more than 214 characters and the name of a module of Node. */
const npmTakes = (name: string): boolean => /^[a-z0-9][a-z0-9-]*$/.test(name) && name.length <= 214 && !builtinModules.includes(name)

describe('the name npm takes for a folder', () => {
  it('is the folder\'s name in lowercase, each run of other characters than letters and digits one hyphen, none at either end', () => {
    const rows: Array<[string, string]> = [
      ['my-app', 'my-app'],
      ['My Site', 'my-site'],
      ['Shop.v2_final', 'shop-v2-final'],
      ['__init__', 'init'],
      ['@scope', 'scope'],
      ['--a--b--', 'a-b'],
      ['App 2', 'app-2'],
      ['2048', '2048']
    ]
    for (const [folder, name] of rows) expect(packageNameFor(folder), folder).toEqual({ name, fromFolder: true })
  })

  it('is cut at the 214 characters npm takes, with no hyphen left at the cut', () => {
    expect(packageNameFor('x'.repeat(300)).name).toBe('x'.repeat(214))
    expect(packageNameFor(`${'a'.repeat(213)}-b`).name).toBe('a'.repeat(213))
  })

  it('is web3site, said not to come from the folder, where nothing is left of the folder\'s name or it is the name of a module of Node', () => {
    for (const folder of ['', '---', '_', '日本語', 'http', 'Fs', 'path']) expect(packageNameFor(folder), folder).toEqual({ name: FALLBACK_NAME, fromFolder: false })
    expect(packageNameFor('node_path')).toEqual({ name: 'node-path', fromFolder: true })
  })

  it('is a name npm takes for every folder', () => {
    for (const folder of ['my-app', 'My Site', 'a.b.c', '.hidden', 'x'.repeat(500), 'été', 'http', 'node_modules', 'favicon.ico', '-', '~tilde~']) expect(npmTakes(packageNameFor(folder).name), folder).toBe(true)
  })
})

describe('init in a folder that holds no project', () => {
  it('writes the folder\'s name as the project\'s name, first in package.json, and says so', async () => {
    const root = folderNamed('My Site')
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('my-site')
    expect(Object.keys(pkgOf(root))[0]).toBe('name')
    expect(ran.out).toContain(words.initNamed('my-site', true, false))
    expect(words.initNamed('my-site', true, false)).toBe('named the project my-site in package.json, after this folder')
  })

  it('names the project in every framework and language the same way', async () => {
    for (const choice of [['react', 'js'], ['vue', 'ts'], ['svelte', 'js'], ['next', 'ts']] as const) {
      const root = folderNamed('Notes App')
      const ran = await init(root, ['--framework', choice[0], '--lang', choice[1]])
      expect(ran.code, `${choice.join('/')}: ${ran.out.join('\n')}`).toBe(0)
      expect(pkgOf(root)['name'], choice.join('/')).toBe('notes-app')
    }
  })

  it('names a package.json that has none, as `npm install orivon-sdk` leaves it, and lists the name among the keys it added', async () => {
    const root = folderNamed('Shop')
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }, null, 2)}\n`)
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('shop')
    const added = ran.out.find((line) => line.startsWith('added to package.json: ')) ?? ''
    expect(added.split(': ')[1]?.split(', ')[0]).toBe('name')
    expect(ran.out).toContain(words.initNamed('shop', true, false))
  })

  it('keeps a name the developer wrote, and says nothing of one', async () => {
    const root = folderNamed('Shop')
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: '@acme/storefront', version: '2.0.0' }, null, 2)}\n`)
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('@acme/storefront')
    expect(ran.out.filter((line) => line.includes('named the project'))).toEqual([])
    expect(ran.out.join('\n')).not.toContain('kept in package.json, where the template has another value: name')
  })

  it('names the project web3site, and says why, in a folder whose name npm takes no package from', async () => {
    const root = folderNamed('http')
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('web3site')
    expect(ran.out).toContain(words.initNamed('web3site', false, false))
    expect(words.initNamed('web3site', false, false)).toContain('write one of your own')
  })
})

describe('the manifest of a site built from a new project', () => {
  it('keeps the id its folder gave, and takes the name as npm writes it', () => {
    for (const folder of ['my-site', 'My Site', 'Shop.v2_final', 'App 2']) {
      const named = packageFields({ name: packageNameFor(folder).name }, folder)
      const unnamed = packageFields({}, folder)
      expect(named.id, folder).toBe(unnamed.id)
      expect(named.version, folder).toBe(unnamed.version)
      expect(named.name, folder).toBe(packageNameFor(folder).name)
    }
    expect(packageFields({ name: 'my-site' }, 'my-site').name).toBe('my-site')
  })
})

describe('init --desktop', () => {
  /** A Web3site `init --yes` wrote in a folder called `folder`, with the `name` taken out of its package.json: what a project written before init named one looks like. */
  async function unnamed (folder: string): Promise<string> {
    const root = folderNamed(folder)
    expect((await init(root)).code).toBe(0)
    const { name: _name, ...rest } = pkgOf(root)
    writeFileSync(join(root, 'package.json'), `${JSON.stringify(rest, null, 2)}\n`)
    return root
  }

  it('names a project that has none as it adds the shell, and says so', async () => {
    const root = await unnamed('Notes App')
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('notes-app')
    expect(ran.out).toContain(words.initDesktopPackage(['name', ...SHELL_KEYS], false))
    expect(ran.out).toContain(words.initNamed('notes-app', true, false))
  })

  it('names, with --dry-run, the name it would write, and writes nothing', async () => {
    const root = await unnamed('Notes App')
    const before = snapshot(root)
    const ran = await init(root, ['--desktop', '--dry-run'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(snapshot(root)).toEqual(before)
    expect(ran.out).toContain(words.initDesktopPackage(['name', ...SHELL_KEYS], true))
    expect(ran.out).toContain(words.initNamed('notes-app', true, true))
    expect(words.initNamed('notes-app', true, true)).toBe('would name the project notes-app in package.json, after this folder')
  })

  it('keeps the name a project has, and adds no line for it', async () => {
    const root = folderNamed('Notes App')
    expect((await init(root)).code).toBe(0)
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ ...pkgOf(root), name: 'my-notes' }, null, 2)}\n`)
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('my-notes')
    expect(ran.out.filter((line) => line.includes('named the project') || line.includes('name the project'))).toEqual([])
    expect(ran.out).toContain(words.initDesktopPackage(SHELL_KEYS, false))
  })

  it('names the project it writes in a folder that holds none, once, and --dry-run says so beside the files it would write', async () => {
    const root = folderNamed('Notes App')
    const dry = await init(root, ['--desktop', '--dry-run', '--yes'])
    expect(dry.code, dry.out.join('\n')).toBe(0)
    expect(snapshot(root)).toEqual({})
    expect(dry.out).toContain(words.initNamed('notes-app', true, true))
    expect(dry.out.filter((line) => line.includes('name the project'))).toHaveLength(1)
    const ran = await init(root, ['--desktop', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(pkgOf(root)['name']).toBe('notes-app')
    expect(ran.out.filter((line) => line.includes('named the project'))).toEqual([words.initNamed('notes-app', true, false)])
    expect(existsSync(join(root, 'main.cjs')) && SHELL.every((file) => existsSync(join(root, file)))).toBe(true)
  })
})
