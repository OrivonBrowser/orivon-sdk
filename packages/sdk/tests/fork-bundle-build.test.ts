// What `build` does with a script a component forks: it bundles it for Orivon as it bundles a page's scripts, one ES module that
// holds what the script imports (Node's modules by the shim, a package by its own files), and writes it at the address the fork
// names, so the call works as it is written: the file of the public folder a path leads to, the asset a bundler emits for a URL
// beside the code. What the bundle holds is listed in the manifest and hashed with the rest of the site, and what the script uses
// is declared as before. A Node module the shim has none for stops the build, naming the module and the line that loads it.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'
import { reactProject } from './docs-pages-fixtures.ts'
import { blockAfter, plainSite, runCli, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'
import { withShim } from './docs-pages-checks.ts'
import * as words from '../src/words.ts'

vi.setConfig({ testTimeout: 180_000 })

const app = (call: string): string => `import { fork } from 'node:child_process'\n\nexport default function App () {\n  const child = fork(${call})\n  child.on('message', () => undefined)\n  return null\n}\n`
const PACKAGE = {
  'node_modules/tiny-greeting/package.json': '{ "name": "tiny-greeting", "version": "1.0.0", "main": "index.js" }\n',
  'node_modules/tiny-greeting/index.js': "exports.greeting = (name) => 'the package says hi to ' + name\n"
}
const CHILD = "import { writeFileSync } from 'node:fs'\nimport { greeting } from 'tiny-greeting'\nimport { stamp } from './stamp.js'\n\nwriteFileSync('out.txt', greeting('child') + stamp)\nprocess.send('written')\n"
const STAMP = "export const stamp = ' (stamped by a file beside the script)'\n"

/**
 * What a script imports that is not a file beside it: the specifiers of its static `import` and `export ... from` statements, and
 * of its `import()` calls. Read from the script's syntax: the shim's own tables write such a statement inside a string.
 */
function bareImports (text: string): string[] {
  const named: string[] = []
  const take = (node: ts.Node | undefined): void => { if (node !== undefined && ts.isStringLiteralLike(node)) named.push(node.text) }
  const walk = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) take(node.moduleSpecifier)
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) take(node.arguments[0])
    ts.forEachChild(node, walk)
  }
  walk(ts.createSourceFile('built.js', text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS))
  return named
}

/** Whether `text` parses as an ES module, which Node says by loading nothing: `--check` of a `.mjs` file. */
function parsesAsModule (text: string): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-fork-bundle-'))
  try {
    writeFileSync(join(dir, 'script.mjs'), text)
    return spawnSync(process.execPath, ['--check', join(dir, 'script.mjs')]).status === 0
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

interface Manifest { assets: string[], capabilities: unknown }
const manifestOf = (dir: string): Manifest => JSON.parse(readFileSync(join(dir, 'dist/.well-known/orivon.json'), 'utf8')) as Manifest

/** The script a build wrote that `source` was: its text, with what makes it one a worker of the site loads. */
function expectBundled (text: string): void {
  expect(bareImports(text)).toEqual([])
  expect(text).toContain('the package says hi to')
  expect(text).toContain('stamped by a file beside the script')
  expect(parsesAsModule(text)).toBe(true)
}

describe('a script the fork names by a path', () => {
  const files = { ...reactProject(app("'/child.js'")), ...PACKAGE, 'public/child.js': CHILD, 'public/stamp.js': STAMP }

  it('is bundled at its path, with what it imports from Node, from a package and from a file beside it, and what it uses is declared', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code, run.text).toBe(0)
    expect(blockAfter(run.text, 'Permissions').split('\n')[1]).toMatch(/^ {2}fs +.*public\/child\.js:1$/)
    expectBundled(readFileSync(join(dir, 'dist/child.js'), 'utf8'))
    const manifest = manifestOf(dir)
    expect(manifest.capabilities).toEqual({ fs: {} })
    expect(manifest.assets).toContain('child.js')
    expect(run.lines).toContain(words.forkedBundled(1))
    expect(readFileSync(join(dir, 'public/child.js'), 'utf8')).toBe(CHILD)
  }))

  it('is the same bytes on a second build of the same source', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    expect((await runCli(dir, ['build'], undefined, 150_000)).code).toBe(0)
    const first = readFileSync(join(dir, 'dist/child.js'))
    expect((await runCli(dir, ['build'], undefined, 150_000)).code).toBe(0)
    expect(readFileSync(join(dir, 'dist/child.js')).equals(first)).toBe(true)
  }))

  it('leaves no scratch of the bundling in the project\'s state folder', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    expect((await runCli(dir, ['build'], undefined, 150_000)).code).toBe(0)
    expect(readdirSync(join(dir, '.orivon')).filter((name) => /fork/i.test(name))).toEqual([])
  }))
})

describe('a script the fork names by a URL beside the code', () => {
  const files = { ...reactProject(app("new URL('./child.js', import.meta.url)")), ...PACKAGE, 'src/child.js': CHILD, 'src/stamp.js': STAMP }

  it('is bundled in the asset the bundler emitted for it, under that asset\'s own name', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code, run.text).toBe(0)
    const manifest = manifestOf(dir)
    const shipped = manifest.assets.filter((asset) => /(^|\/)child[^/]*\.js$/.test(asset))
    expect(shipped).toHaveLength(1)
    expectBundled(readFileSync(join(dir, 'dist', shipped[0] as string), 'utf8'))
    expect(manifest.capabilities).toEqual({ fs: {} })
    expect(readdirSync(join(dir, 'dist/assets')).filter((name) => name.startsWith('child'))).toHaveLength(1)
  }))
})

describe('a script a script forks', () => {
  const files = {
    ...reactProject(app("'/child.js'")),
    ...PACKAGE,
    'public/child.js': "import { fork } from 'node:child_process'\nimport { stamp } from './stamp.js'\nfork('/grandchild.js')\nprocess.send(stamp)\n",
    'public/stamp.js': STAMP,
    'public/grandchild.js': "import { greeting } from 'tiny-greeting'\nimport fs from 'node:fs'\nfs.writeFileSync('g.txt', greeting('grandchild'))\n"
  }

  it('is bundled too, and the script that forks it is bundled with its fork call as written', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code, run.text).toBe(0)
    const grandchild = readFileSync(join(dir, 'dist/grandchild.js'), 'utf8')
    expect(bareImports(grandchild)).toEqual([])
    expect(grandchild).toContain('the package says hi to')
    const child = readFileSync(join(dir, 'dist/child.js'), 'utf8')
    expect(bareImports(child)).toEqual([])
    expect(child).toContain('/grandchild.js')
    expect(run.lines).toContain(words.forkedBundled(2))
  }))
})

describe('a script that imports a Node module the shim has none for', () => {
  const files = { ...reactProject(app("'/child.js'")), 'public/child.js': "import quic from 'node:quic'\nquic.listen()\n" }

  it('stops the build, naming the module and the line of the script that loads it, and writes no site', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code).toBe(1)
    expect(run.text).toMatch(/problem public\/child\.js:1: .*quic.* is a Node builtin the Orivon shim has no module for/)
    expect(existsSync(join(dir, 'dist'))).toBe(false)
  }))
})

describe('a script whose package loads a Node module the shim has none for', () => {
  const files = {
    ...reactProject(app("'/child.js'")),
    'node_modules/old-tool/package.json': '{ "name": "old-tool", "version": "1.0.0", "main": "index.js" }\n',
    'node_modules/old-tool/index.js': "const quic = require('node:quic')\nexports.isWorker = () => quic.isWorker\n",
    'public/child.js': "import { isWorker } from 'old-tool'\nprocess.send(isWorker)\n"
  }

  it('is bundled, the package given a module that throws when it is required, with a warning at the line of the package that loads it', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code, run.text).toBe(0)
    expect(run.text).toMatch(/warning node_modules\/old-tool\/index\.js:1: .*quic.* is a Node module the shim has none for/)
    expect(existsSync(join(dir, 'dist/child.js'))).toBe(true)
  }))
})

describe('a site of plain pages', () => {
  const files = plainSite("import { fork } from 'node:child_process'\nfork('/child.js')\n", 'main.js', { ...PACKAGE, 'child.js': CHILD, 'stamp.js': STAMP })

  it('has the script bundled at its path, where the folder held it as it was', withShim('aliases', async () => {
    const dir = writeFolder(files)
    const run = await runCli(dir, ['build'], undefined, 100_000)
    expect(run.code, run.text).toBe(0)
    expectBundled(readFileSync(join(dir, 'dist/child.js'), 'utf8'))
    expect(manifestOf(dir).assets).toContain('child.js')
  }))

  it('has a script named beside the code bundled where the folder held it', withShim('aliases', async () => {
    const dir = writeFolder(plainSite("import { fork } from 'node:child_process'\nfork(new URL('./jobs/child.js', import.meta.url))\n", 'main.js', { ...PACKAGE, 'jobs/child.js': CHILD, 'jobs/stamp.js': STAMP }))
    const run = await runCli(dir, ['build'], undefined, 100_000)
    expect(run.code, run.text).toBe(0)
    expectBundled(readFileSync(join(dir, 'dist/jobs/child.js'), 'utf8'))
  }))
})

describe('a site that forks nothing', () => {
  it('prints no line about forked scripts and runs no bundler for them', withShim('aliases', async () => {
    const dir = writeFolder(plainSite("console.log('hi')\n"))
    const run = await runCli(dir, ['build'], undefined, 100_000)
    expect(run.code, run.text).toBe(0)
    expect(run.lines.filter((line) => /fork/i.test(line))).toEqual([])
  }))
})
