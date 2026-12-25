// `init` at the root of a workspace, one or more of whose packages is an Electron app: it names the folder to run `init` in, or
// every such package, and writes nothing. In a package of a workspace that names no package manager and holds no lock file,
// the commands it writes run the workspace's own package manager.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import * as words from '../src/words.ts'
import { writeFolder } from './docs-pages-support.ts'
import { withoutInvite } from './init-invite-support.ts'

const pkg = (fields: Record<string, unknown>): string => `${JSON.stringify({ name: 'one', version: '1.0.0', ...fields }, null, 2)}\n`
const ELECTRON = { electron: '43.4.0' }

/** An Electron app whose TypeScript main tsc compiles into `build/`, with a build script and a page. */
const DESKTOP = {
  'package.json': pkg({ name: 'desktop', main: 'build/index.js', devDependencies: { ...ELECTRON, typescript: '5.9.3' }, scripts: { 'build:dist': 'tsc' } }),
  'tsconfig.json': JSON.stringify({ compilerOptions: { outDir: 'build', rootDir: '.' } }),
  'index.ts': "import { BrowserWindow } from 'electron'\nnew BrowserWindow({}).loadFile('static/index.html')\n",
  'static/index.html': '<!doctype html>\n'
}

/** `files` of a package, laid under `folder` of the workspace. */
const under = (folder: string, files: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text]))

async function init (cwd: string): Promise<{ code: number, out: string[], err: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { cwd, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) }
  return { code: await main(['init'], io), out, err }
}

const WEB = { 'package.json': pkg({ name: 'web', scripts: { build: 'node build.js' } }) }

describe('init at the root of a workspace', () => {
  it('names the one package that is an Electron app as the folder to run init in, and writes nothing', async () => {
    const root = writeFolder({ 'package.json': pkg({ private: true, workspaces: ['packages/*'], scripts: { build: 'lage build' } }), ...under('packages/desktop', DESKTOP), ...under('packages/web', WEB) })
    const ran = await init(root)
    expect(ran).toMatchObject({ code: 1, err: [], out: [words.findingLine({ level: 'problem', file: 'package.json', what: words.initWorkspaceApp('packages/desktop') })] })
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
    expect(existsSync(join(root, 'packages/desktop/orivon.json'))).toBe(false)
  })

  it('lists every package that is one, from workspaces written as an object, past a folder a pattern takes out', async () => {
    const workspaces = { packages: ['apps/*', 'tools/**', '!tools/old'] }
    const root = writeFolder({ 'package.json': pkg({ private: true, workspaces }), ...under('apps/one', DESKTOP), ...under('tools/deep/two', DESKTOP), ...under('tools/old', DESKTOP), ...under('apps/web', WEB) })
    expect((await init(root)).out).toEqual([words.findingLine({ level: 'problem', file: 'package.json', what: words.initWorkspaceApps(['apps/one', 'tools/deep/two']) })])
  })

  it('reads the packages of a pnpm workspace from pnpm-workspace.yaml', async () => {
    const root = writeFolder({ 'package.json': pkg({ private: true }), 'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n  - \"!packages/web\"\n", ...under('packages/desktop', DESKTOP), ...under('packages/web', WEB) })
    expect((await init(root)).out).toEqual([words.findingLine({ level: 'problem', file: 'package.json', what: words.initWorkspaceApp('packages/desktop') })])
  })
})

describe('init in a package of a workspace', () => {
  it('runs the workspace\'s package manager, named at its root, where the package names none and holds no lock file', async () => {
    const root = writeFolder({ 'package.json': pkg({ private: true, packageManager: 'yarn@4.17.1', workspaces: ['packages/*'] }), 'yarn.lock': '', ...under('packages/desktop', DESKTOP) })
    const ran = await init(join(root, 'packages/desktop'))
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(withoutInvite(JSON.parse(readFileSync(join(root, 'packages/desktop/orivon.json'), 'utf8')) as Record<string, unknown>)).toEqual({ electron: { main: 'index.ts', page: 'static/index.html', build: 'yarn run build:dist' } })
  })

  it('runs the one whose lock file is at the root, and its own where it names one', async () => {
    const root = writeFolder({ 'package.json': pkg({ private: true, workspaces: ['packages/*'] }), 'pnpm-lock.yaml': '', ...under('packages/desktop', DESKTOP) })
    expect((await init(join(root, 'packages/desktop'))).out).toContainEqual(expect.stringMatching(/^ {2}build +pnpm run build:dist$/))
    const own = writeFolder({ 'package.json': pkg({ private: true, workspaces: ['packages/*'] }), 'pnpm-lock.yaml': '', ...under('packages/desktop', { ...DESKTOP, 'package-lock.json': '{}' }) })
    expect((await init(join(own, 'packages/desktop'))).out).toContainEqual(expect.stringMatching(/^ {2}build +npm run build:dist$/))
  })
})
