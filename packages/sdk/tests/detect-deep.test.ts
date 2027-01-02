// Code nested as deep as a minified bundle writes it: each walker over the parsed tree reads to the end of a chain of
// thousands of parts without running out of call stack, and a file its parser cannot read is named.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { failureFindings } from '../src/adapters/failure.ts'
import { pluginFinding } from '../src/adapters/left-builtins.ts'
import { nextSettingsMissing } from '../src/adapters/next-check.ts'
import { pluginLineMissing } from '../src/adapters/plugin-line.ts'
import { nodesOf } from '../src/commands/init-electron-configs.ts'
import { readMain } from '../src/commands/init-electron-main.ts'
import { indexOf } from '../src/commands/init-electron-tree.ts'
import { crawl } from '../src/detect/crawl.ts'
import { projectResolver } from '../src/detect/resolve.ts'
import { scanSource } from '../src/detect/scan.ts'
import { parseSource } from '../src/detect/source.ts'
import { TooDeep } from '../src/detect/parse-file.ts'
import { fatalLoads } from '../src/electron/addon-fatal.ts'
import { membersRead } from '../src/electron/auto-package.ts'
import { readSites } from '../src/electron/file-reads.ts'
import { freeNamesIn } from '../src/electron/free-names.ts'
import { globbed } from '../src/electron/glob-imports.ts'
import { readServerCode } from '../src/server/detect.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const MANY = 50_000
/** An `else if` and a `?:` nest to the right, and the parser itself reads them only some thousands deep. */
const NESTED = 1_500
/** Many times what a walk takes, under a loaded runner, and far less than one that climbs or copies the chain at each link. */
const SLOW = 20_000

const USE = "require('fs').readFileSync('data/a.json')"
const TAIL = `;require('bindings')('x');win.loadFile('index.html');MADE_BY_THE_BUILD;import.meta.glob('./x/*.js');require('node:path')`

const FORMS: Readonly<Record<string, string>> = {
  'a comma chain': `var a, win;${'a=1,'.repeat(MANY)}${USE}`,
  'a + chain of strings': `var s, win;s=${'"a"+'.repeat(MANY)}${USE}`,
  'a && chain': `var a, win;${'a&&'.repeat(MANY)}${USE}`,
  'a method chain': `var a, win;a${'.b()'.repeat(MANY)}.c(${USE})`,
  'an else-if chain': `var a, win;${'if(a){}else '.repeat(NESTED)}{${USE}}`,
  'a nested ?:': `var a, win;${'a?1:'.repeat(NESTED)}${USE}`
}

const folders: string[] = []
afterAll(() => { for (const folder of folders) rmSync(folder, { recursive: true, force: true }) })

function folderOf (files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'orivon-deep-'))
  folders.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

function timed<Made> (run: () => Made): Made {
  const from = performance.now()
  const made = run()
  expect(performance.now() - from).toBeLessThan(SLOW)
  return made
}

describe.each(Object.entries(FORMS))('%s', (_name, code) => {
  const text = code + TAIL

  it('is read by detection to its end', () => {
    const { uses } = timed(() => scanSource(text, 'main.js'))
    expect(uses.find((use) => use.member === 'readFileSync')?.args).toEqual(['data/a.json'])
  })

  it('is read by each walk an Electron build makes', async () => {
    const root = folderOf({ 'main.js': text, 'data/a.json': '{}', 'index.html': '<title>t</title>' })
    const file = join(root, 'main.js')
    const trees = new Map<string, ts.SourceFile>()
    const { uses } = timed(() => crawl([{ file, role: 'main', package: null }], { dir: root, resolver: projectResolver(root), packages: false, trees }))
    const tree = trees.get(file) as ts.SourceFile

    expect(timed(() => readSites(root, trees, uses, { fs: ['readFileSync'] }))).toHaveLength(1)
    expect(timed(() => freeNamesIn(text, 'main.js'))).toContain('MADE_BY_THE_BUILD')
    expect(timed(() => fatalLoads([], [file], ['bindings']))).toEqual([file])
    expect(timed(() => indexOf(tree)).calls.has('readFileSync')).toBe(true)
    const reads = timed(() => nodesOf(tree, (node): node is ts.CallExpression => ts.isCallExpression(node) && node.getText(tree) === USE))
    expect(reads).toHaveLength(1)
    expect(timed(() => membersRead(reads[0] as ts.CallExpression))).toEqual([])
    expect(timed(() => readMain(root, file, () => root)).loads).toEqual([{ kind: 'file', values: ['index.html'] }])
    expect(await globbed(text, file, root, {})).toBeDefined()
    expect(timed(() => readServerCode(root, 'main.js')).connects).toBe(false)
  })

  it('is read by the walks over a built script and over a configuration', async () => {
    const built = folderOf({ 'out/main.js': `${code};require("node:fs")` })
    const project = projectOf({ 'orivon.json': '{}' })
    const page = { relative: 'main.js', canonical: '/main.js', absolute: join(built, 'out/main.js'), size: 0 }
    expect(timed(() => pluginFinding(project, 'out', [page]))?.what).toMatch(/^this page script loads '(node:)?fs' with a call/)

    const vite = projectOf({ 'orivon.json': '{}', 'package.json': '{ "devDependencies": { "vite": "8.4.2" } }', 'vite.config.js': `${code}\nexport default {}` })
    await pluginLineMissing(vite, { uses: [] } as never)
    const next = projectOf({ 'orivon.json': '{}', 'package.json': '{ "dependencies": { "next": "16.0.0" } }', 'next.config.js': `${code}\nmodule.exports = {}` })
    await nextSettingsMissing(next)
  })
})

describe('a file nested deeper than its parser reads', () => {
  const text = `var a;${'if(a){}else '.repeat(50_000)}{}`

  it('is named, with what is wrong with it', () => {
    expect(() => parseSource(text, 'dist/main.bundle.js')).toThrow(new TooDeep('dist/main.bundle.js'))
    expect(failureFindings(new TooDeep('dist/main.bundle.js'))).toEqual([{ level: 'problem', file: 'dist/main.bundle.js', what: words.nestedTooDeep }])
  })

  it('is named from the project folder by detection', () => {
    const root = folderOf({ 'src/main.js': text })
    expect(() => crawl([{ file: join(root, 'src/main.js'), role: 'main', package: null }], { dir: root, resolver: projectResolver(root) })).toThrow(new TooDeep('src/main.js'))
  })
})
