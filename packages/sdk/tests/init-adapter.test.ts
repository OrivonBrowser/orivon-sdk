// `init` in a project of a framework the SDK builds itself (a Vite project, and React, Vue or Svelte on it) writes `{"framework": ...}`
// and no command: `start` and `build` run that project through its adapter, and a written `build` would make the project built by its
// own commands, whose Node imports get no shim. A row built by its commands keeps its `build` and `start`, and so does a project whose
// developer passes one of the four flags.
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { main } from '../src/main.ts'
import { loadProject, makingOf } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

const TREES = fileURLToPath(new URL('./fixtures/frameworks/', import.meta.url))
const SCRIPTS = { dev: 'vite', build: 'tsc -b && vite build', preview: 'vite preview' }

/** A project folder: the package.json of `pkg` and the files named, a `.gitignore` among them when it is given. */
function projectOf (pkg: Record<string, unknown>, files: Readonly<Record<string, string>> = {}): string {
  const root = temporary()
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'my-site', version: '1.0.0', ...pkg }))
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text)
  return root
}

async function init (root: string, argv: string[] = []): Promise<{ code: number, out: string[], err: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(['init', ...argv], { cwd: root, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out, err }
}

const written = (root: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>
const row = (id: string): (typeof FRAMEWORKS)[number] => FRAMEWORKS.find((one) => one.id === id) as (typeof FRAMEWORKS)[number]

describe('init in a project of a framework the SDK builds itself', () => {
  it.each([
    ['vite', {}],
    ['react', { react: '^19.0.0' }],
    ['vue', { vue: '^3.5.0' }],
    ['svelte', { svelte: '^5.0.0' }]
  ])('writes only the framework %s, with no build and no start, though the project has the scripts of its own tool', async (framework, libraries) => {
    const root = projectOf({ scripts: SCRIPTS, devDependencies: { vite: '^8.4.0', ...libraries } })
    const ran = await init(root)
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toBe(`${JSON.stringify({ framework }, null, 2)}\n`)
  })

  it('prints what it found, the sentence about addresses and the caveat of routing, what it added to .gitignore and the next commands, and no line of a command it did not write', async () => {
    const root = projectOf({ scripts: SCRIPTS, devDependencies: { vite: '^8.4.0' } }, { '.gitignore': 'node_modules\n' })
    const ran = await init(root)
    expect(ran.out).toEqual([
      words.initDetected('Vite', words.initByDependency('vite')),
      words.initWroteSite(['orivon.json']),
      words.initAddressesLine(words.ADDRESSES_FROM_ROOT),
      words.initRoutingLine(row('vite').routing),
      words.initIgnored(['dist', '.orivon']),
      ...words.initNextSite(true)
    ])
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toBe('node_modules\ndist/\n.orivon/\n')
  })

  it('writes a project that `makingOf` makes through Vite, so `start` and `build` use the adapter', async () => {
    const root = projectOf({ devDependencies: { vite: '^8.4.0', react: '^19.0.0' } })
    await init(root)
    const loaded = loadProject(root)
    expect(loaded.findings).toEqual([])
    expect(makingOf(loaded.project as Project)).toMatchObject({ maker: 'vite' })
    expect((loaded.project as Project).settings.build).toBeUndefined()
  })

  it('writes a build for a row exactly when the project is then made by its commands, for every row of the table that has a build', async () => {
    const seen: string[] = []
    for (const one of FRAMEWORKS.filter((candidate) => candidate.build !== undefined)) {
      const root = temporary()
      cpSync(join(TREES, one.id), root, { recursive: true })
      expect((await init(root)).code, one.id).toBe(0)
      const project = loadProject(root).project as Project
      const maker = makingOf(project)?.maker
      expect(maker, `${one.id} is made by something`).toBeDefined()
      expect(project.settings.build !== undefined, `${one.id} writes a build when its commands make it`).toBe(maker === 'command')
      expect(project.settings.start !== undefined, `${one.id} writes a start when its commands serve it`).toBe(maker === 'command')
      seen.push(`${one.id}:${String(maker)}`)
    }
    expect(seen).toContain('vite:vite')
    expect(seen).toContain('next:command')
    expect(seen).toContain('sveltekit:command')
  })

  it.each([
    [['--build', 'npm run build'], { build: { command: 'npm run build', output: 'dist' }, start: { command: 'vite', url: 'http://localhost:5173' } }],
    [['--dev', 'npm run dev'], { build: { command: 'vite build', output: 'dist' }, start: { command: 'npm run dev', url: 'http://localhost:5173' } }],
    [['--output', 'build'], { build: { command: 'vite build', output: 'build' }, start: { command: 'vite', url: 'http://localhost:5173' } }],
    [['--dev-url', 'http://localhost:3100'], { build: { command: 'vite build', output: 'dist' }, start: { command: 'vite', url: 'http://localhost:3100' } }]
  ])('keeps the build and the start of the row for the developer who passes %j, since they have said how the project builds or serves', async (argv, expected) => {
    const root = projectOf({ devDependencies: { vite: '^8.4.0' } })
    const ran = await init(root, argv)
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(written(root)).toMatchObject({ framework: 'vite', ...expected })
  })
})
