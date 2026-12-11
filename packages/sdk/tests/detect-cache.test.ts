// The cache detection keeps in the project's state folder: what each file it read gave, kept by the file's bytes, so that a
// second run reads no file that has not changed, a file that changed is read again with each file whose reading depended on
// it, and a cache another version of the SDK wrote is not read at all.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { crawl } from '../src/detect/crawl.ts'
import type { Crawled } from '../src/detect/crawl.ts'
import { entriesOf } from '../src/detect/entries.ts'
import { detect } from '../src/detect/index.ts'
import { projectResolver } from '../src/detect/resolve.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { COMMONJS } from './detect-packages-fixtures.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** Every file under `dir` dated a minute ago, as files are that were not just written. */
function aged (dir: string): void {
  const then = new Date(Date.now() - 60_000)
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) utimesSync(join(entry.parentPath, entry.name), then, then)
  }
}

function projectOf (files: Readonly<Record<string, string>>): Project {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-cache-')))
  folders.push(dir)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  aged(dir)
  const loaded = loadProject(dir)
  if (loaded.project === undefined) throw new Error(loaded.findings.map((finding) => finding.what).join('; '))
  return loaded.project
}

const cacheOf = (project: Project): string => join(project.stateDir, 'cache')

/** One run of the crawl over `project`, with its cache. */
const run = (project: Project, cache = cacheOf(project)): Crawled =>
  crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir), cache })

/** What a run found, its notes beside each use. */
const answerOf = (crawled: Crawled): unknown[] => crawled.uses.map((use) => [use, crawled.notes.get(use) ?? null])

const LISTEN = {
  'orivon.json': '{ "framework": "html" }\n',
  'index.html': '<script type="module" src="/main.js"></script>\n',
  'main.js': "import http from 'node:http'\nimport { PORT } from './config.js'\nhttp.createServer().listen(PORT)\n",
  'config.js': 'export const PORT = 8080\n',
  'other.js': "import fs from 'node:fs'\nfs.readFileSync('a')\n"
}

describe('the cache of detection', () => {
  it('lets a second run read no file that has not changed, and answers the same', () => {
    const project = projectOf(COMMONJS)
    const cold = run(project)
    expect(cold.read).toEqual(cold.files)
    expect(cold.files).toEqual(['node_modules/cjs-client/lib/index.js', 'node_modules/cjs-client/lib/util.js', 'src/main.js'])
    const warm = run(project)
    expect(warm.read).toEqual([])
    expect(warm.parsed).toEqual([])
    expect(warm.files).toEqual(cold.files)
    expect(answerOf(warm)).toEqual(answerOf(cold))
    expect(existsSync(join(cacheOf(project), 'detect.json'))).toBe(true)
  })

  it('reads again a file that changed, and finds what it now uses, reading nothing else', () => {
    const project = projectOf(COMMONJS)
    run(project)
    writeFileSync(join(project.dir, 'src/main.js'), "import connect from 'cjs-client'\nimport fs from 'node:fs'\nconnect(fs)\n")
    const warm = run(project)
    expect(warm.read).toEqual(['src/main.js'])
    expect(warm.uses.filter((use) => use.own).map((use) => `${use.module} ${use.file}:${String(use.line)}`)).toEqual(['fs src/main.js:2'])
  })

  it('reads again a file whose constant another file imports, when the file that holds the constant changed', () => {
    const project = projectOf({ ...LISTEN, 'main.js': `${LISTEN['main.js']}import './other.js'\n` })
    expect(run(project).uses.find((use) => use.member === 'Server.listen')?.args).toEqual([8080])
    writeFileSync(join(project.dir, 'config.js'), 'export const PORT = 8081\n')
    const warm = run(project)
    expect(warm.read).toEqual(['config.js', 'main.js'])
    expect(warm.uses.find((use) => use.member === 'Server.listen')?.args).toEqual([8081])
  })

  it('throws away a cache another version of the SDK wrote, whole, and writes its own', () => {
    const project = projectOf(COMMONJS)
    const cold = run(project)
    const file = join(cacheOf(project), 'detect.json')
    const kept = JSON.parse(readFileSync(file, 'utf8')) as { version: string }
    writeFileSync(file, JSON.stringify({ ...kept, version: 'another' }))
    const again = run(project)
    expect(again.read).toEqual(cold.files)
    expect((JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version).toBe(kept.version)
  })

  it('does not stop detection where it cannot be read or written', () => {
    const project = projectOf(COMMONJS)
    const cold = run(project, join(project.dir, 'src/main.js'))
    expect(answerOf(cold)).toEqual(answerOf(run(project, join(project.dir, 'absent'))))
    mkdirSync(cacheOf(project), { recursive: true })
    writeFileSync(join(cacheOf(project), 'detect.json'), '{ not json')
    expect(answerOf(run(project))).toEqual(answerOf(cold))
  })

  it('is kept under the project\'s state folder by detect(), which answers the same from it', async () => {
    const project = projectOf(COMMONJS)
    const cold = await detect(project)
    expect(existsSync(join(project.stateDir, 'cache', 'detect.json'))).toBe(true)
    expect(await detect(project)).toEqual(cold)
  })
})
