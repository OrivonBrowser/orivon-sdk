// `build` in a project its framework builds: the project's own Vite (the one this repository's tools install, linked into the
// project) with a small shim folder in place of the real one, from the command line to the out folder.
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { staleBuild } from '../src/bundle/build-record.ts'
import { supportReportLines } from '../src/commands/site-report.ts'
import { problem } from '../src/findings.ts'
import { detectionOf } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { SMALL_NOTICE, folderOf, smallShim } from './adapter-support.ts'
import { run } from './bundle-support.ts'

const VITE = join(REPO_ROOT, 'node_modules/vite')
const PAGE = '<!doctype html>\n<html><head><title>t</title></head><body><div id="root"></div><script type="module" src="/src/main.js"></script></body></html>\n'
const MAIN = "import { writeFile } from 'node:fs/promises'\nimport http from 'node:http'\n\nawait writeFile('notes.txt', 'a')\nhttp.createServer().listen(8080)\n"
const FILES = { 'orivon.json': '{ "framework": "vite" }', 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }', 'index.html': PAGE, 'src/main.js': MAIN }

function viteProject (files: Readonly<Record<string, string>> = FILES): string {
  const dir = folderOf(files)
  mkdirSync(join(dir, 'node_modules'), { recursive: true })
  symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
  return dir
}

const hashOf = (out: readonly string[]): string | undefined => out.map((line) => /sha256:[0-9a-f]{64}/.exec(line)?.[0]).find((found) => found !== undefined)
const scripts = (folder: string): string => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => readFileSync(join(folder, name), 'utf8')).join('\n')

describe.skipIf(!existsSync(VITE))('build in a project its framework builds', () => {
  const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: smallShim() }

  it('says what the source needs, builds through the project\'s Vite into .orivon/raw, and makes the out folder from it with the manifest that declares it', async () => {
    const root = viteProject()
    const built = await run(root, env, 'build')
    expect(built.err).toEqual([])
    expect(built.code).toBe(0)
    expect(built.out.slice(0, 3)).toEqual(['Permissions', expect.stringMatching(/^ {2}fs +keep files in a private folder +src\/main\.js:1$/), expect.stringMatching(/^ {2}net\.tcp\.listen\.network 8080 +accept connections from the local network +src\/main\.js:5$/)])
    const report = supportReportLines(await detectionOf(loadProject(root).project as Project))
    expect(report.length).toBeGreaterThan(0)
    expect(built.out.slice(3, 3 + report.length)).toEqual(report)
    expect(built.out[3 + report.length]).toMatch(/^> Vite \d+\.\d+\.\d+\S* build$/)
    expect(built.out).toContainEqual(expect.stringMatching(/^Copied \.orivon\/raw to dist: \d+ files$/))
    expect(existsSync(join(root, 'dist/index.html'))).toBe(true)
    const manifest = JSON.parse(readFileSync(join(root, 'dist/.well-known/orivon.json'), 'utf8')) as Record<string, unknown>
    expect(manifest).toMatchObject({ id: 'acme-shop', capabilities: { fs: expect.anything(), net: { tcp: { listen: { network: ['8080'] } } } } })
    const code = scripts(join(root, 'dist'))
    expect(code).toContain('small-shim:')
    expect(code).toContain(SMALL_NOTICE)
    expect(code).not.toContain('__vite-browser-external')
    expect(staleBuild(loadProject(root).project as Project)).toEqual([])
  }, 60_000)

  it('gives the same site for the same source, and reads the out folder as stale once something else wrote into it', async () => {
    const root = viteProject()
    const first = await run(root, env, 'build')
    const second = await run(root, env, 'build')
    expect(first.code).toBe(0)
    expect(second.code).toBe(0)
    expect(hashOf(first.out)).toBeDefined()
    expect(hashOf(second.out)).toBe(hashOf(first.out))
    writeFileSync(join(root, 'dist/index.html'), '<!doctype html><title>by hand</title>')
    expect(staleBuild(loadProject(root).project as Project).map((found) => found.level)).toEqual(['problem'])
  }, 60_000)

  it('replaces a dist the project\'s own Vite left, and builds again from .orivon/raw with --no-run', async () => {
    const root = viteProject({ ...FILES, 'dist/index.html': '<!doctype html><title>left by vite build</title>' })
    const built = await run(root, env, 'build')
    expect(built.code).toBe(0)
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).not.toContain('left by vite build')
    const again = await run(root, env, 'build', '--no-run')
    expect(again.code).toBe(0)
    expect(again.out.some((line) => line.startsWith('> Vite'))).toBe(false)
    expect(hashOf(again.out)).toBe(hashOf(built.out))
    const bare = viteProject()
    const none = await run(bare, env, 'build', '--no-run')
    expect(none.code).toBe(1)
    expect(none.out).toContain(words.findingLine(problem('.orivon/raw', words.buildNoOutputNoRun)))
  }, 60_000)

  it('stops on a built-in the shim has no module for, names it, and writes no out folder', async () => {
    const root = viteProject({ ...FILES, 'src/main.js': "import cluster from 'node:cluster'\nconsole.log(cluster)\n" })
    const built = await run(root, env, 'build')
    expect(built.code).toBe(1)
    expect(built.out).toContain("problem src/main.js:1: 'node:cluster' is a Node builtin the Orivon shim has no module for")
    expect(existsSync(join(root, 'dist'))).toBe(false)
  }, 60_000)

  it('says that the project has no Vite when none is installed in it', async () => {
    const root = folderOf(FILES)
    const built = await run(root, env, 'build')
    expect(built.code).toBe(1)
    expect(built.out.at(-1)).toBe(words.findingLine(problem('package.json', words.adaptersNoVite)))
  })
})
