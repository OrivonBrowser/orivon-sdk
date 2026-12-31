// What `build` finds in a page script a project's own command wrote with a Node built-in still in it: a static import (the
// script does not load), a call that loads one, or a bundler's stand-in. One finding, naming the plugin line of the bundler.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { pluginFinding } from '../src/adapters/left-builtins.ts'
import type { BundleFile } from '../src/bundle/walk.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'
import { run } from './bundle-support.ts'
import { ENV, handBuilt } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const WEBPACK_PROJECT = { 'orivon.json': '{ "build": { "command": "webpack", "output": "dist" } }', 'package.json': '{ "name": "shop", "devDependencies": { "webpack": "5.113.0" } }' }

/** The finding for an output folder of `scripts`, in a project of `files`. */
function findingOf (scripts: Readonly<Record<string, string>>, files: Readonly<Record<string, string>> = WEBPACK_PROJECT): ReturnType<typeof pluginFinding> {
  const project = projectOf({ ...files, ...Object.fromEntries(Object.entries(scripts).map(([name, text]) => [`out/${name}`, text])) })
  const written: BundleFile[] = Object.keys(scripts).sort().map((name) => ({ relative: name, canonical: `/${name}`, absolute: join(project.dir, 'out', name), size: 0 }))
  return pluginFinding(project, 'out', written)
}

describe('a page script with a Node built-in still in it', () => {
  it('is a problem when it imports one: the script does not load', () => {
    expect(findingOf({ 'main.js': 'import fs from "node:fs";\nconsole.log(fs)\n' })).toEqual({ level: 'problem', file: 'out/main.js', what: words.buildBuiltinImported('node:fs', 'webpack') })
    expect(findingOf({ 'main.mjs': 'export { EventEmitter } from "events";\n' })).toEqual({ level: 'problem', file: 'out/main.mjs', what: words.buildBuiltinImported('events', 'webpack') })
  })

  it('is a warning when a call loads one, by require, by esbuild\'s __require or by import(): it throws only where it runs', () => {
    expect(findingOf({ 'main.js': '(()=>{var __webpack_require__=1;e.exports=require("events")})()\n' })).toEqual({ level: 'warning', file: 'out/main.js', what: words.buildBuiltinCalled('events', 'webpack') })
    expect(findingOf({ 'a.js': 'var fs = __require("node:fs/promises");\n' })?.what).toBe(words.buildBuiltinCalled('node:fs/promises', 'webpack'))
    expect(findingOf({ 'a.js': 'const load = () => import(`node:http`);\n' })?.what).toBe(words.buildBuiltinCalled('node:http', 'webpack'))
  })

  it('is a warning when it holds the stand-in webpack or Vite left in the place of one', () => {
    const webpack = '/***/ "?5621":\n/*!************************!*\\\n  !*** events (ignored) ***!\n  \\************************/\n/***/ (() => {\n/* (ignored) */\n/***/ })\n'
    expect(findingOf({ 'main.js': webpack }, { 'orivon.json': '{}' })).toEqual({ level: 'warning', file: 'out/main.js', what: words.buildBuiltinStandIn('events', 'webpack') })
    expect(findingOf({ 'index.js': 'const __vite_browser_external = {};\n// __vite-browser-external\n' }, { 'orivon.json': '{}' })?.what).toBe(words.buildBuiltinStandIn(undefined, 'vite'))
  })

  it('is said once, the import before a call, of the first script that holds one', () => {
    const found = findingOf({ 'a.js': 'require("fs")\n', 'b.js': 'import "node:http"\n', 'c.js': 'import "node:net"\n' })
    expect(found).toEqual({ level: 'problem', file: 'out/b.js', what: words.buildBuiltinImported('node:http', 'webpack') })
  })

  it('names the line of the bundler the script or the project names: Next before the rest, then webpack\'s own code, then the package', () => {
    const page = { 'main.js': 'import "node:fs"\n' }
    expect(findingOf(page, { 'orivon.json': '{}', 'package.json': '{ "dependencies": { "next": "16.0.0", "esbuild": "1.0.0" } }' })?.what).toBe(words.buildBuiltinImported('node:fs', 'next'))
    expect(findingOf(page, { 'orivon.json': '{}', 'package.json': '{ "devDependencies": { "esbuild": "0.28.2" } }' })?.what).toBe(words.buildBuiltinImported('node:fs', 'esbuild'))
    expect(findingOf(page, { 'orivon.json': '{}', 'package.json': '{ "devDependencies": { "vite": "8.4.2" } }' })?.what).toBe(words.buildBuiltinImported('node:fs', 'vite'))
    expect(findingOf(page, { 'orivon.json': '{}' })?.what).toBe(words.buildBuiltinImported('node:fs', undefined))
    expect(words.buildBuiltinImported('node:fs', 'webpack')).toContain("import { orivon } from 'orivon-sdk/webpack'")
    expect(words.buildBuiltinImported('node:fs', 'esbuild')).toContain("import { orivon } from 'orivon-sdk/esbuild'")
    expect(words.buildBuiltinImported('node:fs', 'next')).toContain("import { withOrivon } from 'orivon-sdk/next'")
  })
})

describe('what is not a built-in left in a page script', () => {
  it('is code that names one in a string, a package of its own, a file that is no script, and nothing in an Electron app', () => {
    expect(findingOf({ 'docs.js': 'const sample = "const fs = require(\'fs\')"; const other = `import fs from "node:fs"`\n' })).toBeUndefined()
    expect(findingOf({ 'main.js': 'require("left-pad"); import("./chunk.js")\n' })).toBeUndefined()
    expect(findingOf({ 'main.js.map': '{"sourcesContent":["import fs from \\"node:fs\\""]}', 'notes.txt': 'import "node:fs"' })).toBeUndefined()
    const electron = { ...WEBPACK_PROJECT, 'orivon.json': '{ "electron": { "main": "main.js", "page": "out/index.html" } }' }
    expect(findingOf({ 'renderer.js': 'const fs = require("fs")\nimport "node:path"\n' }, electron)).toBeUndefined()
  })
})

describe('build of a project whose own command wrote a page script with a built-in in it', () => {
  it('stops on an import of one before it writes the out folder, and names the plugin line', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html><title>t</title><script type="module" src="./main.js"></script>\n', 'main.js': 'import http from "node:http";\nhttp.createServer()\n' }, { 'package.json': '{ "name": "built-site", "devDependencies": { "esbuild": "0.28.2" } }' })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(1)
    expect(ran.out).toContain(words.findingLine({ level: 'problem', file: 'build/main.js', what: words.buildBuiltinImported('node:http', 'esbuild') }))
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })

  it('builds with a warning for a call that loads one', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html><title>t</title><script src="./main.js"></script>\n', 'main.js': 'try { require("crypto") } catch {}\n' })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(ran.out).toContain(words.findingLine({ level: 'warning', file: 'build/main.js', what: words.buildBuiltinCalled('crypto', undefined) }))
  })
})

describe('the line the dev page shows a project webpack or esbuild builds', () => {
  it('is the one each finding names, from the export the page names', () => {
    const page = readFileSync(join(REPO_ROOT, 'docs/site-dev.md'), 'utf8')
    const section = page.slice(page.indexOf('\n## A project webpack or esbuild builds\n'), page.indexOf('\n## What no tool says\n'))
    expect(section).toContain('`plugins: [orivon()]`')
    for (const bundler of ['webpack', 'esbuild'] as const) {
      expect(section).toContain(`\`orivon-sdk/${bundler}\``)
      expect(words.buildBuiltinImported('fs', bundler)).toContain(`import { orivon } from 'orivon-sdk/${bundler}', and plugins: [orivon()]`)
    }
  })
})
