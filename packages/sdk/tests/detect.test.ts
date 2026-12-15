// detect() over whole projects: the entries of the framework, the crawl of the project's own files from them, and the
// permissions their uses need. The React projects hold the page's examples as the page prints them, the
// `highlight-next-line` comments taken out.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { ENTRY_RULES } from '../src/detect/entries.ts'
import { detect } from '../src/detect/index.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import type { Project, ProjectSettings } from '../src/project.ts'
import * as words from '../src/words.ts'

const FIXTURES = fileURLToPath(new URL('./fixtures/detect/', import.meta.url))
const SRC = fileURLToPath(new URL('../src/', import.meta.url))

const states: string[] = []
afterAll(() => { for (const folder of states.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** The project in `dir`, its state folder (where detection keeps its cache) in a new folder of its own, so a fixture's folder is never written. */
function projectIn (dir: string, settings: Partial<ProjectSettings> = {}): Project {
  const packageFile = join(dir, 'package.json')
  const stateDir = mkdtempSync(join(tmpdir(), 'orivon-detect-state-'))
  states.push(stateDir)
  return {
    dir,
    file: null,
    settings: { detectPermissions: true, identifyAsElectron: true, keepSourceMaps: false, port: 4780, out: 'dist', gate: 'page', ...settings },
    manifestSource: {},
    packageJson: existsSync(packageFile) ? JSON.parse(readFileSync(packageFile, 'utf8')) as Record<string, unknown> : null,
    stateDir,
    outDir: join(dir, 'dist')
  }
}

const fixture = (name: string, settings: Partial<ProjectSettings> = {}): Project => projectIn(join(FIXTURES, name), settings)
/** What orivon.json holds for a folder of pages: `init` writes it, and it is what makes a root page the entry of a project. */
const PAGES: Partial<ProjectSettings> = { framework: 'html' }
const rowsOf = async (name: string, settings: Partial<ProjectSettings> = {}): Promise<string[]> => (await detect(fixture(name, settings))).rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)

describe('the page\'s React example', () => {
  it('needs fs at src/App.tsx:3 and a listen on 8080 at src/App.tsx:14, and prints the page\'s block byte for byte', async () => {
    const found = await detect(fixture('react-notes'))
    expect(found.rows).toEqual([
      { permission: 'fs', value: null, reads: words.READS_FS, file: 'src/App.tsx', line: 3 },
      { permission: 'net.tcp.listen.local', value: '8080', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/App.tsx', line: 14 }
    ])
    expect(found.capabilities).toEqual({ fs: {}, net: { tcp: { listen: { local: ['8080'] } } } })
    expect(found.warnings).toEqual([])
    expect(permissionsBlock(found.rows).join('\n')).toBe([
      'Permissions',
      '  fs                          keep files in a private folder      src/App.tsx:3',
      '  net.tcp.listen.local 8080   accept connections on this device   src/App.tsx:14'
    ].join('\n'))
  })

  it('records every use with its place, its arguments and its role, in the order of files and lines', async () => {
    const found = await detect(fixture('react-notes'))
    expect(found.uses.map(({ module, member, args, line, column }) => [module, member, args, line, column])).toEqual([
      ['http', null, [], 2, 1],
      ['fs/promises', null, [], 3, 1],
      ['http', 'createServer', [null], 10, 25],
      ['fs/promises', 'readFile', ['note.txt', 'utf8'], 11, 27],
      ['http', 'Server.listen', [8080, '127.0.0.1', null], 14, 12],
      ['http', 'Server.close', [], 17, 14],
      ['fs/promises', 'writeFile', ['note.txt', null], 27, 30]
    ])
    expect(new Set(found.uses.map(({ file, own, package: inPackage, role }) => `${file} ${String(own)} ${String(inPackage)} ${role}`))).toEqual(new Set(['src/App.tsx true null page']))
  })

  it('answers the same for the framework named in orivon.json as for the one the folder shows, and the same each time', async () => {
    const detected = await detect(fixture('react-notes'))
    expect(await detect(fixture('react-notes', { framework: 'react' }))).toEqual(detected)
    expect(await detect(fixture('react-notes', { framework: 'vite' }))).toEqual(detected)
    expect(await detect(fixture('react-notes'))).toEqual(detected)
  })

  it('of the first Web3site, which reads no file, needs the listen alone, at src/App.tsx:11', async () => {
    expect(await rowsOf('react-first')).toEqual(['net.tcp.listen.local 8080 src/App.tsx:11'])
  })
})

describe('a port', () => {
  it('held in a constant of the file is the constant\'s value', async () => {
    expect(await rowsOf('listen-const', PAGES)).toEqual(['net.tcp.listen.network 8080 main.js:5'])
  })

  it('held in a constant another module of the project exports is that constant\'s value', async () => {
    expect(await rowsOf('listen-imported', PAGES)).toEqual(['net.tcp.listen.local 8080 main.js:4', 'net.tcp.listen.local 8081 main.js:5'])
  })

  it('in an options object is its port, reached through a tsconfig path', async () => {
    expect(await rowsOf('paths-alias')).toEqual(['net.tcp.listen.local 9090 src/server/index.tsx:4'])
  })

  it('the code does not write is a warning with its file and line, and no permission', async () => {
    const found = await detect(fixture('listen-unknown', PAGES))
    expect(found.rows.map((row) => row.permission)).toEqual(['fs'])
    expect(found.warnings).toEqual([{ kind: 'port', text: words.warnPort('net.tcp.listen.network', '<port>'), file: 'main.js', line: 7 }])
    expect(found.capabilities).toEqual({ fs: {} })
  })
})

describe('fs', () => {
  it('is an import of promises from fs and a require of fs', async () => {
    expect(await rowsOf('fs-promises-named', PAGES)).toEqual(['fs main.js:1'])
    expect(await rowsOf('fs-require', PAGES)).toEqual(['fs main.js:1'])
  })

  it('is not an import of its types alone, nor an import in a file no entry reaches', async () => {
    for (const name of ['fs-type-only', 'fs-unreached']) {
      const found = await detect(fixture(name, name === 'fs-type-only' ? PAGES : {}))
      expect(found, name).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
    }
  })
})

describe('the entries of a project', () => {
  it('of plain HTML are every page\'s scripts, inline ones read in place, and not a script of another host or of data', async () => {
    const found = await detect(fixture('plain-pages', PAGES))
    expect(found.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['net.tcp.listen.network about.js:3', 'fs index.html:10'])
    expect(found.uses.find((use) => use.file === 'index.html')).toMatchObject({ module: 'fs/promises', member: null, line: 10, column: 7 })
    expect(found.capabilities).toEqual({ fs: {}, net: { tcp: { listen: { network: ['8081'] } } } })
  })

  it('are a row of data for every framework the SDK knows and for each name orivon.json takes', () => {
    expect(Object.keys(ENTRY_RULES).sort()).toEqual([...new Set([...FRAMEWORKS.map((row) => row.id), 'react', 'vue', 'svelte', 'next', 'sveltekit', 'html'])].sort())
  })

  it('of a folder of pages are read under the one reading of `framework` that decides how the project is made: the name orivon.json gives, or a page at the root of a project that has an orivon.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orivon-detect-'))
    const page = '<script type="module">import fs from "node:fs"</script>\n'
    const rows = async (project: Project): Promise<string[]> => (await detect(project)).rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)
    const withFile = (settings: Partial<ProjectSettings> = {}): Project => ({ ...projectIn(dir, settings), file: join(dir, 'orivon.json') })
    try {
      writeFileSync(join(dir, 'index.html'), page)
      expect(await rows(projectIn(dir)), 'a folder with no orivon.json is never read as a folder of pages').toEqual([])
      expect(await rows(withFile()), 'a page at the root of a project that has an orivon.json').toEqual(['fs index.html:1'])
      expect(await rows(projectIn(dir, { framework: 'html' }))).toEqual(['fs index.html:1'])
      rmSync(join(dir, 'index.html'))
      mkdirSync(join(dir, 'public'))
      writeFileSync(join(dir, 'public', 'index.html'), page)
      expect(await rows(withFile()), 'a page in a folder, with nothing that names the folder').toEqual([])
      expect(await rows(withFile({ framework: 'html' }))).toEqual(['fs public/index.html:1'])
      expect(await rows(withFile({ site: 'public' })), 'a folder that `site` names holds pages').toEqual(['fs public/index.html:1'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('of a folder with no framework the SDK reads are none, and so is what it uses', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orivon-detect-'))
    try {
      writeFileSync(join(dir, 'main.js'), "import fs from 'node:fs'\n")
      expect(await detect(projectIn(dir))).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

/** The relative modules `file` imports by a static import or re-export of values, and the bare names it imports so. */
function staticImports (file: string): { relative: string[], bare: string[] } {
  const text = readFileSync(file, 'utf8')
  const found = [...text.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)].map((match) => match[1] as string)
  return { relative: found.filter((name) => name.startsWith('.')).map((name) => join(dirname(file), name)), bare: found.filter((name) => !name.startsWith('.')) }
}

describe('the cost of detection', () => {
  it('loads TypeScript only when it reads a file: nothing the Permissions block or detect() imports statically reaches it', () => {
    const seen = new Set<string>()
    const bare = new Set<string>()
    const queue = [join(SRC, 'detect/index.ts'), join(SRC, 'detect/table.ts')]
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      if (seen.has(file)) continue
      seen.add(file)
      const imports = staticImports(file)
      queue.push(...imports.relative)
      for (const name of imports.bare) bare.add(name)
    }
    expect(seen.has(join(SRC, 'detect/entries.ts'))).toBe(true)
    expect([...bare].filter((name) => name === 'typescript')).toEqual([])
    expect([...seen].filter((file) => /detect[\\/](?:scan|scope|fold|resolve|crawl)\.ts$/.test(file))).toEqual([])
  })
})
