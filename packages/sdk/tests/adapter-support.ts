// What the tests of the adapters share: a small shim folder shaped as the real package is (its `exports`, its table of
// names, its compiled files), the real shim when the environment names one that is built, and a project in a new folder.
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll } from 'vitest'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'

const folders: string[] = []
afterAll(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A new temporary folder holding `files` (relative path to text), removed when the file's tests end. */
export function folderOf (files: Readonly<Record<string, string>>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-sdk-adapters-')))
  folders.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

/** The project the folder of `files` holds. */
export function projectOf (files: Readonly<Record<string, string>>): Project {
  const loaded = loadProject(folderOf(files))
  if (loaded.project === undefined) throw new Error(loaded.findings.map((finding) => finding.what).join('; '))
  return loaded.project
}

/** The notice the small shim's shared file carries, as the real one carries its licence line. */
export const SMALL_NOTICE = '/*! small shim, MIT License. The full licence text: LICENSE */'

const SMALL_EXPORTS = {
  './node/*': { types: './dist/types/*.d.ts', import: './dist/node/*.js', require: './dist/cjs/*.cjs', default: './dist/node/*.js' },
  './electron': { browser: './dist/electron/index.js', node: './dist/ssr/electron.cjs', default: './dist/electron/index.js' },
  './aliases': './dist/aliases.json',
  './*': './src/shim/*',
  './package.json': './package.json'
}

const SMALL_NODE = ['fs', 'fs/promises', 'http', 'path', 'events', 'sqlite']
const moduleText = (name: string): string => `import { mark } from '${name.includes('/') ? '../../' : '../'}chunks/chunk-SMALL.js'\nexport const name = mark('${name}')\nexport const join = (...parts) => parts.join('/')\nexport default { name, join }\n`

/** A folder shaped as the shim package: six Node modules, `electron`, a table that names them and three built-ins it has no module for. */
export function smallShim (): string {
  const modules: Record<string, string> = { electron: '@orivon/shim/electron', '@electron/remote': '@orivon/shim/electron' }
  for (const name of SMALL_NODE) {
    if (name !== 'sqlite') modules[name] = `@orivon/shim/node/${name}`
    modules[`node:${name}`] = `@orivon/shim/node/${name}`
  }
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: '@orivon/shim', version: '0.0.0', type: 'module', exports: SMALL_EXPORTS }),
    'dist/aliases.json': JSON.stringify({ schema: 1, modules, unmapped: ['cluster', 'punycode', 'node:test'] }),
    'dist/chunks/chunk-SMALL.js': `${SMALL_NOTICE}\nexport const mark = (name) => \`small-shim:\${name}\`\n`,
    'dist/electron/index.js': "import { mark } from '../chunks/chunk-SMALL.js'\nexport const ipcRenderer = { name: mark('electron') }\nexport default { ipcRenderer }\n",
    'dist/ssr/electron.cjs': "module.exports = { stub: 'small-shim:electron-stub' }\n"
  }
  for (const name of SMALL_NODE) {
    files[`dist/node/${name}.js`] = moduleText(name)
    files[`dist/cjs/${name}.cjs`] = `module.exports = { name: 'small-shim-cjs:${name}' }\n`
  }
  return folderOf(files)
}

/** The folder of the real shim the environment names, when its compiled modules are there; undefined otherwise. */
export function builtShim (): string | undefined {
  const named = process.env['ORIVON_SHIM_ROOT']
  return named !== undefined && named !== '' && existsSync(join(named, 'dist', 'aliases.json')) ? realpathSync(named) : undefined
}

/** A copy of `source` in a new temporary folder, with `node_modules` of the copy a link to `modules` when one is given. */
export function copyOf (source: string): string {
  const root = folderOf({})
  cpSync(source, root, { recursive: true })
  return root
}
