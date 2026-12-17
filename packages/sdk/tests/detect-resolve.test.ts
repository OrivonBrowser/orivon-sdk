// Where an import leads, for detection: the project's own files by TypeScript's resolver and its tsconfig `paths`, a
// package by the fields a browser build reads (`exports` with the browser's conditions, `imports`, `browser`, `module`,
// `main`), and by the fields Node reads for the code of an Electron app's main process.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { projectResolver } from '../src/detect/resolve.ts'
import type { Resolved } from '../src/detect/resolve.ts'
import { BROWSER_FIELD, EXPORTS_CONDITIONS, PATHS_AND_PACKAGES } from './detect-packages-fixtures.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

function folderOf (files: Readonly<Record<string, string>>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-resolve-')))
  folders.push(dir)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}

/** What `resolved` names, with its file from `dir` and `/` between folders. */
const shown = (dir: string, resolved: Resolved): string => {
  const from = (file: string): string => file.slice(dir.length + 1).split(sep).join('/')
  if (resolved.kind === 'own') return `own ${from(resolved.file)}`
  if (resolved.kind === 'package') return `package ${resolved.name} ${resolved.file === null ? 'no file' : from(resolved.file)}`
  return resolved.kind
}

describe('an import of the project\'s own code', () => {
  it('follows a relative path and the tsconfig paths, before a package of the same name', () => {
    const dir = folderOf(PATHS_AND_PACKAGES)
    const { resolve } = projectResolver(dir)
    const main = join(dir, 'src/main.ts')
    expect(shown(dir, resolve('@app/server', main))).toBe('own src/app/server.ts')
    expect(shown(dir, resolve('./app/server.ts', main))).toBe('own src/app/server.ts')
    expect(shown(dir, resolve('net-helper', main))).toBe('own src/vendor/net-helper.ts')
    expect(shown(dir, resolve('listener', join(dir, 'src/app/server.ts')))).toBe('package listener node_modules/listener/esm/index.js')
    expect(shown(dir, resolve('./absent.ts', main))).toBe('missing')
    expect(shown(dir, resolve('left-pad', main))).toBe('package left-pad no file')
  })
})

describe('an import of a package', () => {
  it('takes, of its exports, the browser\'s conditions on a page and Node\'s in an Electron app\'s main process', () => {
    const dir = folderOf(EXPORTS_CONDITIONS)
    const { resolve } = projectResolver(dir)
    const main = join(dir, 'src/main.js')
    expect(shown(dir, resolve('conditional', main))).toBe('package conditional node_modules/conditional/browser.mjs')
    expect(shown(dir, resolve('conditional/helper', main))).toBe('package conditional node_modules/conditional/helper-browser.mjs')
    expect(shown(dir, resolve('conditional', main, { side: 'node' }))).toBe('package conditional node_modules/conditional/node.mjs')
    expect(shown(dir, resolve('conditional/helper', main, { side: 'node' }))).toBe('package conditional node_modules/conditional/helper.mjs')
    expect(shown(dir, resolve('conditional/internal/secret.js', main))).toBe('package conditional no file')
    expect(shown(dir, resolve('conditional/main-ignored.js', main))).toBe('package conditional no file')
  })

  it('takes the browser field on a page, its entry and the files and names it swaps, and leaves it in Node', () => {
    const dir = folderOf(BROWSER_FIELD)
    const { resolve } = projectResolver(dir)
    const main = join(dir, 'src/main.js')
    const inside = join(dir, 'node_modules/mapped/browser.js')
    expect(shown(dir, resolve('mapped', main))).toBe('package mapped node_modules/mapped/browser.js')
    expect(shown(dir, resolve('mapped', main, { side: 'node' }))).toBe('package mapped node_modules/mapped/index.js')
    expect(shown(dir, resolve('swapped', main))).toBe('package swapped node_modules/swapped/web.js')
    expect(shown(dir, resolve('swapped', main, { side: 'node' }))).toBe('package swapped node_modules/swapped/node.js')
    expect(shown(dir, resolve('./lib/server.js', inside, { inPackage: true }))).toBe('empty')
    expect(shown(dir, resolve('./lib/server', inside, { inPackage: true }))).toBe('empty')
    expect(shown(dir, resolve('fs', inside, { inPackage: true }))).toBe('empty')
    expect(shown(dir, resolve('net', inside, { inPackage: true }))).toBe('package mapped node_modules/mapped/lib/net-shim.js')
    expect(shown(dir, resolve('./lib/server.js', inside, { inPackage: true, side: 'node' }))).toBe('package mapped node_modules/mapped/lib/server.js')
  })

  it('says which built-ins a package\'s browser field swaps for the files it holds', () => {
    const dir = folderOf(BROWSER_FIELD)
    const { swapsName } = projectResolver(dir)
    expect(swapsName('fs', join(dir, 'node_modules/mapped/browser.js'))).toBe(true)
    expect(swapsName('http', join(dir, 'node_modules/mapped/lib/server.js'))).toBe(false)
    expect(swapsName('fs', join(dir, 'node_modules/swapped/node.js'))).toBe(false)
  })

  it('reads module before main on a page, main in Node, a folder\'s index, a scoped name, imports, and a dependency of its own first', () => {
    const dir = folderOf({
      'src/main.js': '',
      'node_modules/listener/package.json': '{ "name": "listener", "module": "esm/index.js", "main": "cjs" }\n',
      'node_modules/listener/esm/index.js': '',
      'node_modules/listener/cjs/index.js': '',
      'node_modules/@scope/kit/package.json': '{ "name": "@scope/kit", "imports": { "#dep": { "browser": "./dep-browser.js", "default": "./dep.js" }, "#other": "other" } }\n',
      'node_modules/@scope/kit/index.js': '',
      'node_modules/@scope/kit/sub/index.js': '',
      'node_modules/@scope/kit/dep.js': '',
      'node_modules/@scope/kit/dep-browser.js': '',
      'node_modules/@scope/kit/node_modules/other/package.json': '{ "name": "other", "main": "own.js" }\n',
      'node_modules/@scope/kit/node_modules/other/own.js': '',
      'node_modules/other/package.json': '{ "name": "other", "main": "hoisted.js" }\n',
      'node_modules/other/hoisted.js': ''
    })
    const { resolve } = projectResolver(dir)
    const main = join(dir, 'src/main.js')
    const kit = join(dir, 'node_modules/@scope/kit/index.js')
    expect(shown(dir, resolve('listener', main))).toBe('package listener node_modules/listener/esm/index.js')
    expect(shown(dir, resolve('listener', main, { side: 'node' }))).toBe('package listener node_modules/listener/cjs/index.js')
    expect(shown(dir, resolve('@scope/kit', main))).toBe('package @scope/kit node_modules/@scope/kit/index.js')
    expect(shown(dir, resolve('@scope/kit/sub', main))).toBe('package @scope/kit node_modules/@scope/kit/sub/index.js')
    expect(shown(dir, resolve('#dep', kit, { inPackage: true }))).toBe('package @scope/kit node_modules/@scope/kit/dep-browser.js')
    expect(shown(dir, resolve('#dep', kit, { inPackage: true, side: 'node' }))).toBe('package @scope/kit node_modules/@scope/kit/dep.js')
    expect(shown(dir, resolve('#other', kit, { inPackage: true }))).toBe('package other node_modules/@scope/kit/node_modules/other/own.js')
    expect(shown(dir, resolve('other', kit, { inPackage: true }))).toBe('package other node_modules/@scope/kit/node_modules/other/own.js')
    expect(shown(dir, resolve('other', main))).toBe('package other node_modules/other/hoisted.js')
    expect(shown(dir, resolve('./sub', kit, { inPackage: true }))).toBe('package @scope/kit node_modules/@scope/kit/sub/index.js')
  })
})

describe('a browser field that swaps a package\'s entry for its own name', () => {
  it('leads nowhere, and ends', () => {
    const dir = folderOf({
      'src/main.js': '',
      'node_modules/self/package.json': '{ "name": "self", "main": "index.js", "browser": { "./index.js": "self" } }\n',
      'node_modules/self/index.js': ''
    })
    expect(shown(dir, projectResolver(dir).resolve('self', join(dir, 'src/main.js')))).toBe('missing')
  })
})

describe('an alias of the project\'s own files', () => {
  it('leads to a file TypeScript does not read, such as a component, by the tsconfig paths', () => {
    const dir = folderOf({
      'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }\n',
      'src/main.ts': '',
      'src/App.vue': '<script setup lang="ts"></script>\n',
      'src/util.ts': ''
    })
    const { resolve } = projectResolver(dir)
    const main = join(dir, 'src/main.ts')
    expect(shown(dir, resolve('@/App.vue', main))).toBe('own src/App.vue')
    expect(shown(dir, resolve('@/util', main))).toBe('own src/util.ts')
    expect(shown(dir, resolve('@/Absent.vue', main))).toBe('package @/Absent.vue no file')
  })

  it('takes SvelteKit\'s $lib to src/lib before SvelteKit has written its tsconfig, and by the one it writes after', () => {
    const files = { 'src/routes/+page.svelte': '', 'src/lib/util.ts': '', 'src/lib/Card.svelte': '' }
    for (const written of [{}, {
      'tsconfig.json': '{ "extends": "./.svelte-kit/tsconfig.json" }\n',
      '.svelte-kit/tsconfig.json': '{ "compilerOptions": { "paths": { "$lib": ["../src/lib"], "$lib/*": ["../src/lib/*"] } } }\n'
    }]) {
      const dir = folderOf({ ...files, ...written })
      const { resolve } = projectResolver(dir)
      const page = join(dir, 'src/routes/+page.svelte')
      expect(shown(dir, resolve('$lib/util', page))).toBe('own src/lib/util.ts')
      expect(shown(dir, resolve('$lib/Card.svelte', page))).toBe('own src/lib/Card.svelte')
    }
  })
})
