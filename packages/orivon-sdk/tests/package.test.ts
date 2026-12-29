import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as site from 'orivon-site'

const PACKAGE = join(import.meta.dirname, '..')
const ROOT = join(PACKAGE, '..', '..')

const json = (path: string): Record<string, unknown> => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
const own = json(join(PACKAGE, 'package.json'))
const exportsMap = own['exports'] as Record<string, unknown>

/** Every file path an `exports` value names, with a `*` standing for each module name given. */
function targets (value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(targets)
  return []
}

describe('the package', () => {
  it('is orivon-sdk, MIT, one version with the rest, and the root workspace is named so that the name is free', () => {
    expect(own).toMatchObject({ name: 'orivon-sdk', license: 'MIT', type: 'module', private: true, bin: { 'orivon-sdk': './bin/orivon-sdk.js' } })
    expect(own['version']).toBe(json(join(ROOT, 'package.json'))['version'])
    expect(json(join(ROOT, 'package.json'))['name']).toBe('orivon-sdk-workspace')
  })

  it('depends on the command line, the page library, the contracts and the shim, and on nothing else', () => {
    expect(Object.keys(own['dependencies'] as object).sort()).toEqual(['orivon-cli', 'orivon-contracts', 'orivon-shim', 'orivon-site'])
    const shim = (json(join(ROOT, 'packages', 'sdk', 'package.json'))['dependencies'] as Record<string, string>)['orivon-shim']
    expect((own['dependencies'] as Record<string, string>)['orivon-shim']).toBe(shim)
  })

  it('carries a LICENSE that is the MIT text, a NOTICE, and a README, all in the files it publishes', () => {
    expect(readFileSync(join(PACKAGE, 'LICENSE'), 'utf8')).toBe(readFileSync(join(ROOT, 'LICENSE-MIT'), 'utf8'))
    for (const file of ['LICENSE', 'NOTICE', 'README.md']) expect(own['files'], file).toContain(file)
  })

  it('names the specifiers a project uses and no others', () => {
    expect(Object.keys(exportsMap)).toEqual(['.', './globals', './types/electron', './vite', './next', './webpack', './esbuild', './linux', './plugin', './electron', './node/*', './package.json'])
  })

  it('has the electron specifier carry the conditions the shim carries, each for a module and for require', () => {
    const electron = exportsMap['./electron'] as Record<string, unknown>
    expect(Object.keys(electron)).toEqual(['browser', 'node', 'default'])
    for (const condition of Object.values(electron)) expect(condition).toEqual({ import: './electron.js', require: './electron.cjs' })
    expect(exportsMap['./node/*']).toEqual({ import: './node/*.js', require: './node/*.cjs' })
  })

  it('names a file that is in the package for every specifier that is not a pattern, and publishes each of them (package.json is always published)', () => {
    const files = own['files'] as string[]
    for (const path of targets({ ...exportsMap, './node/*': undefined, './package.json': undefined })) {
      expect(existsSync(join(PACKAGE, path)), path).toBe(true)
      expect(files.some((entry) => path === `./${entry}` || path.startsWith(`./${entry}/`)), path).toBe(true)
    }
    expect(files).toContain('node')
  })

  it('has a generated file for the import and the require of every module the pattern can name, in the node folder it publishes', () => {
    expect(statSync(join(PACKAGE, 'node')).isDirectory()).toBe(true)
    for (const name of ['fs', 'fs/promises', 'http', 'path', 'events']) {
      expect(existsSync(join(PACKAGE, 'node', `${name}.js`)), `${name}.js`).toBe(true)
      expect(existsSync(join(PACKAGE, 'node', `${name}.cjs`)), `${name}.cjs`).toBe(true)
    }
  })
})

describe('the import', () => {
  it('re-exports everything orivon-site does, isOrivon among it', async () => {
    const mine = await import('../index.js')
    expect(Object.keys(mine).sort()).toEqual(Object.keys(site).sort())
    expect(Object.keys(mine)).toContain('isOrivon')
    for (const name of Object.keys(site)) expect((mine as Record<string, unknown>)[name], name).toBe((site as Record<string, unknown>)[name])
  })

  it('answers isOrivon() with false where there is no window and no orivon', async () => {
    const { isOrivon } = await import('../index.js')
    expect(isOrivon()).toBe(false)
  })

  it.each([
    ['vite', () => import('../vite.js'), () => import('orivon-cli/vite')],
    ['next', () => import('../next.js'), () => import('orivon-cli/next')],
    ['webpack', () => import('../webpack.js'), () => import('orivon-cli/webpack')],
    ['esbuild', () => import('../esbuild.js'), () => import('orivon-cli/esbuild')],
    ['plugin', () => import('../plugin.js'), () => import('orivon-cli/plugin')]
  ] as const)('has ./%s re-export the module of the command line that holds that adapter, without a copy', async (_name, mine, theirs) => {
    const [ours, adapter] = await Promise.all([mine(), theirs()]) as Array<Record<string, unknown>>
    expect(Object.keys(adapter as object).length).toBeGreaterThan(0)
    expect(Object.keys(ours as object).sort()).toEqual(Object.keys(adapter as object).sort())
    for (const key of Object.keys(adapter as object)) expect((ours as Record<string, unknown>)[key], key).toBe((adapter as Record<string, unknown>)[key])
  })

  it('gives the Vite plugin from ./vite, beside the adapter that adds it', async () => {
    const vite = await import('../vite.js') as Record<string, unknown>
    expect(Object.keys(vite).sort()).toEqual(['orivon', 'viteAdapter'])
    expect(typeof vite['orivon']).toBe('function')
  })

  it.each([['webpack', () => import('../webpack.js')], ['esbuild', () => import('../esbuild.js')]] as const)('gives the %s plugin from ./%s, and nothing else', async (_name, mine) => {
    const module = await mine() as Record<string, unknown>
    expect(Object.keys(module)).toEqual(['orivon'])
    expect(typeof module['orivon']).toBe('function')
  })
})

/** What plain Node (no bundler, no test runner) answers from inside the package, which names itself by its own specifiers. */
function node (...args: string[]): { status: number | null, out: string, err: string } {
  const ran = spawnSync(process.execPath, args, { cwd: PACKAGE, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } })
  return { status: ran.status, out: ran.stdout.trim(), err: ran.stderr.trim() }
}

describe('the specifiers, resolved by Node', () => {
  it('imports and requires the package in Node, where there is no window, and isOrivon() is false', () => {
    expect(node('--input-type=module', '-e', "import { isOrivon } from 'orivon-sdk'; console.log(isOrivon())")).toEqual({ status: 0, out: 'false', err: '' })
    expect(node('-e', "console.log(require('orivon-sdk').isOrivon())")).toEqual({ status: 0, out: 'false', err: '' })
  })

  it.each([
    ['orivon-sdk/node/fs', 'node/fs.js', 'node/fs.cjs'],
    ['orivon-sdk/node/fs/promises', 'node/fs/promises.js', 'node/fs/promises.cjs'],
    ['orivon-sdk/electron', 'electron.js', 'electron.cjs']
  ])('sends %s to a file for import and to another for require', (specifier, esm, cjs) => {
    const resolved = node('--input-type=module', '-e', `console.log(import.meta.resolve('${specifier}'))`)
    expect(resolved.out.endsWith(`/orivon-sdk/${esm}`), resolved.out + resolved.err).toBe(true)
    const required = node('-e', `console.log(require.resolve('${specifier}'))`)
    // `require.resolve` answers a path in the system's own separators, where `import.meta.resolve` answers a URL.
    expect(required.out.split(sep).join('/').endsWith(`/orivon-sdk/${cjs}`), required.out + required.err).toBe(true)
  })

  it('sends electron to the same files under the browser and the node conditions, as the shim does by its own', () => {
    for (const condition of ['browser', 'node']) {
      const resolved = node(`--conditions=${condition}`, '--input-type=module', '-e', "console.log(import.meta.resolve('orivon-sdk/electron'))")
      expect(resolved.out.endsWith('/orivon-sdk/electron.js'), condition + resolved.err).toBe(true)
    }
  })

  it('refuses a path into the package that is not one of its specifiers', () => {
    expect(node('--input-type=module', '-e', "console.log(import.meta.resolve('orivon-sdk/bin/orivon-sdk.js'))").err).toContain('ERR_PACKAGE_PATH_NOT_EXPORTED')
  })
})
