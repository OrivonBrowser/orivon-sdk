// How long detection takes over the React template and the packages its page imports: a cold run, with no cache, and a
// warm one that reads the cache the first wrote. It needs those packages installed: ORIVON_SDK_FIXTURE_MODULES names a
// node_modules folder that holds react, react-dom and react-router with what they depend on (`npm install` of the
// template's versions); without it the test is skipped.
//
// Measured on 2026-12-11 on the machine that set the budgets (8 cores, shared with other work), React 19.3.1 and React
// Router 8.5.4: 91 files crawled, 9 of them parsed. Under vitest, the first detect() of the process (TypeScript's load
// included) took 1188 ms and the warm one 73 ms; in plain Node, detect() took 186 to 242 ms cold once TypeScript was
// loaded, and 13 to 22 ms warm. The budgets leave room for a loaded machine.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { builtinRule } from '../src/detect/builtins.ts'
import { crawl } from '../src/detect/crawl.ts'
import { entriesOf } from '../src/detect/entries.ts'
import { detect } from '../src/detect/index.ts'
import { projectResolver } from '../src/detect/resolve.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { FIXTURE_MODULES_VARIABLE, builtShim } from './adapter-support.ts'

const COLD_MS = 5000
const WARM_MS = 500

const TEMPLATE = fileURLToPath(new URL('../../../templates/web3site-react/', import.meta.url))
const PROJECT_FILES = ['index.html', 'src', 'tsconfig.json', 'package.json', 'orivon.json']
const PAGE_PACKAGES = ['react', 'react-dom', 'react-router']

const named = process.env[FIXTURE_MODULES_VARIABLE]
const modules = named !== undefined && named !== '' && PAGE_PACKAGES.every((name) => existsSync(join(named, name, 'package.json'))) ? realpathSync(named) : undefined

const folders: string[] = []
afterAll(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** `names` and every package they depend on that `from` holds. */
function closure (from: string, names: readonly string[]): string[] {
  const found = new Set<string>()
  for (const queue = [...names]; queue.length > 0;) {
    const name = queue.shift() as string
    if (found.has(name) || !existsSync(join(from, name, 'package.json'))) continue
    found.add(name)
    const fields = JSON.parse(readFileSync(join(from, name, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
    queue.push(...Object.keys(fields.dependencies ?? {}))
  }
  return [...found]
}

/** A copy of the template with the packages its page imports in its own node_modules, every file dated a minute ago. */
function templateProject (from: string): Project {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-budget-')))
  folders.push(dir)
  for (const name of PROJECT_FILES) cpSync(join(TEMPLATE, name), join(dir, name), { recursive: true })
  for (const name of closure(from, PAGE_PACKAGES)) {
    mkdirSync(join(dir, 'node_modules', name), { recursive: true })
    cpSync(join(from, name), join(dir, 'node_modules', name), { recursive: true, preserveTimestamps: true })
  }
  const then = new Date(Date.now() - 60_000)
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && !entry.parentPath.includes('node_modules')) utimesSync(join(entry.parentPath, entry.name), then, then)
  }
  const loaded = loadProject(dir)
  if (loaded.project === undefined) throw new Error(loaded.findings.map((finding) => finding.what).join('; '))
  return loaded.project
}

describe.skipIf(modules === undefined)(`detection over the React template's packages${modules === undefined ? ` (set ${FIXTURE_MODULES_VARIABLE})` : ''}`, () => {
  it(`takes under ${String(COLD_MS)} ms cold and under ${String(WARM_MS)} ms from the cache of that run, which then reads no file`, async () => {
    const project = templateProject(modules as string)
    let started = performance.now()
    const cold = await detect(project)
    const coldMs = performance.now() - started
    started = performance.now()
    const warm = await detect(project)
    const warmMs = performance.now() - started
    expect(warm).toEqual(cold)
    expect(coldMs).toBeLessThan(COLD_MS)
    expect(warmMs).toBeLessThan(WARM_MS)
    const again = crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir), builtins: builtinRule(builtShim()), cache: join(project.stateDir, 'cache') })
    expect(again.read).toEqual([])
    expect(again.files).toEqual(expect.arrayContaining(['src/main.tsx', 'src/App.tsx', 'node_modules/react-dom/client.js', 'node_modules/react-router/dist/production/index.js']))
  }, 60_000)
})
