// detect() over a React Router, a Gatsby, a Create React App and a Parcel project. The first example of the Web3sites page, as a
// React component each of them takes, gives the page's Permissions block at the file and line of its own code: the fixtures hold
// the golden. What runs elsewhere than in the page is not read: React Router's server entry, its routes file, a `.server` module
// and the exports of a route module that only the server calls (`loader`, `action`, `middleware`, `headers`) with what only they
// use; Gatsby's config, node and ssr files, `src/api/`, and the `getServerData` and `config` of a page with what only they use;
// a file Create React App's one entry does not reach; a Parcel project's files that its entry does not reach. A project whose
// route or entry detection would have to run a file to know keeps the warning that it does not read.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { withoutExports } from '../src/detect/route-exports.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import type { Detection } from '../src/detect/types.ts'
import * as words from '../src/words.ts'
import { pageOf, projectOf, writeFolder } from './docs-pages-support.ts'

const FIXTURES = fileURLToPath(new URL('./fixtures/detect/', import.meta.url))
const copies: string[] = []
afterAll(() => { for (const folder of copies.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** The files, project-relative, that hold a use of Node's or Electron's modules, in order. */
const filesOf = (found: Detection): string[] => [...new Set(found.uses.map((use) => use.file))].sort()
/** The modules the uses name, each once, in order. */
const modulesOf = (found: Detection): string[] => [...new Set(found.uses.map((use) => use.module))].sort()

function copyOf (name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-detect-fw-'))
  copies.push(dir)
  cpSync(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

const detectIn = (files: Readonly<Record<string, string>>): Promise<Detection> => detect(projectOf(writeFolder(files)))
const USE = (module: string): string => `import x from 'node:${module}'\nexport const used = x\n`
const NOTHING: Detection = { uses: [], rows: [], capabilities: {}, warnings: [] }

describe.each([
  { name: 'react-router-first', framework: 'React Router', file: 'app/routes/home.tsx' },
  { name: 'gatsby-first', framework: 'Gatsby', file: 'src/pages/index.tsx' },
  { name: 'cra-first', framework: 'Create React App', file: 'src/App.tsx' },
  { name: 'parcel-first', framework: 'Parcel', file: 'src/App.tsx' }
])('the first example in $framework', ({ name, file }) => {
  it('gives the Permissions block of the page at its own file and line, byte for byte the golden, and no warning', async () => {
    const found = await detect(projectOf(copyOf(name)))
    expect(permissionsBlock(found.rows)).toEqual(readFileSync(join(FIXTURES, name, 'permissions.golden'), 'utf8').trimEnd().split('\n'))
    expect(found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}`)).toEqual([`net.tcp.listen.local 8080 ${file}`])
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080'] } } } })
    expect(found.warnings).toEqual([])
    expect(filesOf(found), 'only the code that runs in the page is read').toEqual([file])
  })

  it('has the page\'s React example as its component, so the fixture changes when the page does', async () => {
    const page = await pageOf('web3sites')
    const variant = page.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === 'react')
    expect(readFileSync(join(FIXTURES, name, file), 'utf8').trimEnd()).toBe(variant?.body.trimEnd())
  })
})

describe('React Router', () => {
  const base = { 'orivon.json': '{ "framework": "react-router" }\n', 'package.json': '{ "name": "notes", "dependencies": { "@react-router/dev": "8.5.5" } }\n', 'app/root.tsx': 'export default function Root() { return null }\n' }
  const routes = (body: string): string => `import { index, route, layout, prefix } from '@react-router/dev/routes'\n\nexport default ${body}\n`

  it('reads app/root, app/entry.client, each route module routes.ts names (a child, a layout and a prefix included) and what they import, and nothing else of app/', async () => {
    const found = await detectIn({
      ...base,
      'app/root.tsx': `${USE('os')}export default function Root() { return null }\n`,
      'app/entry.client.tsx': USE('tls'),
      'app/entry.server.tsx': USE('stream'),
      'app/routes.ts': routes("[index('routes/home.tsx'), layout('layouts/shell.tsx', [route('inbox/:id', 'routes/message.tsx')]), ...prefix('admin', [route('users', 'routes/users.tsx')])] satisfies RouteConfig"),
      'app/routes/home.tsx': 'import { shared } from \'../shared.ts\'\nexport default function Home() { return shared }\n',
      'app/shared.ts': USE('dgram'),
      'app/layouts/shell.tsx': USE('net'),
      'app/routes/message.tsx': USE('zlib'),
      'app/routes/users.tsx': USE('v8'),
      'app/routes/forgotten.tsx': USE('vm'),
      'app/seed.ts': USE('child_process'),
      'app/db.server.ts': USE('http2'),
      'react-router.config.ts': USE('fs')
    })
    expect(filesOf(found)).toEqual(['app/entry.client.tsx', 'app/layouts/shell.tsx', 'app/root.tsx', 'app/routes/message.tsx', 'app/routes/users.tsx', 'app/shared.ts'])
  })

  it('follows a list the file names, a template string with nothing in it, and the assertions, `satisfies`, `!` and parentheses around a route or the list', async () => {
    const found = await detectIn({
      ...base,
      'app/routes.ts': "import { index, route } from '@react-router/dev/routes'\nconst list = [index(`routes/home.tsx`), (route('about', 'routes/about.tsx') as RouteConfigEntry)]\nexport default (list satisfies RouteConfig)!\n",
      'app/routes/home.tsx': USE('net'),
      'app/routes/about.tsx': USE('dgram')
    })
    expect(filesOf(found)).toEqual(['app/routes/about.tsx', 'app/routes/home.tsx'])
    expect(found.warnings).toEqual([])
  })

  it('reads the app folder react-router.config sets', async () => {
    const found = await detectIn({
      ...base,
      'app/root.tsx': USE('os'),
      'react-router.config.ts': "export default { ssr: false, appDirectory: 'src/web' }\n",
      'src/web/root.tsx': USE('net'),
      'src/web/routes.ts': routes("[index('routes/home.tsx')]"),
      'src/web/routes/home.tsx': USE('dgram')
    })
    expect(filesOf(found)).toEqual(['src/web/root.tsx', 'src/web/routes/home.tsx'])
  })

  it('leaves out the exports only the server calls, loader, action, middleware and headers, and what only they use, and keeps what the page uses', async () => {
    const found = await detectIn({
      ...base,
      'app/routes.ts': routes("[index('routes/a.tsx'), route('b', 'routes/b.tsx')]"),
      'app/routes/a.tsx': [
        "import fs from 'node:fs'",
        "import { query } from '../db.ts'",
        "import os from 'node:os'",
        "import dgram from 'node:dgram'",
        "import { createServer } from 'node:net'",
        "import tls, { connect } from 'node:tls'",
        'function stamp() { return os.hostname() }',
        'function shared() { return dgram }',
        'export const headers = () => ({ at: stamp() })',
        "export async function loader() { return fs.readFileSync('a') + String(shared()) }",
        'export const action = async () => query()',
        'export default function A() {',
        '  shared()',
        '  createServer()',
        '  return String(tls) + String(connect)',
        '}',
        ''
      ].join('\n'),
      'app/db.ts': USE('http'),
      'app/routes/b.tsx': [
        "import zlib from 'node:zlib'",
        "import vm from 'node:vm'",
        "import v8 from 'node:v8'",
        'const gzip = () => zlib.gzipSync(\'x\')',
        'function runs() { return vm }',
        'export { gzip as middleware, runs as loader }',
        'export const meta = () => v8',
        'export default function B() { return null }',
        ''
      ].join('\n')
    })
    expect(modulesOf(found)).toEqual(['dgram', 'net', 'tls', 'v8'])
    expect(filesOf(found)).toEqual(['app/routes/a.tsx', 'app/routes/b.tsx'])
    expect(found.uses.filter((use) => use.file === 'app/routes/a.tsx' && use.module === 'net').map((use) => use.line), 'a line stays where the file writes it').toContain(5)
  })

  it('reads every file of app/routes for flatRoutes(), a folder by its route or index file, and not a hidden file', async () => {
    const found = await detectIn({
      ...base,
      'app/routes.ts': "import { flatRoutes } from '@react-router/fs-routes'\nexport default flatRoutes()\n",
      'app/routes/_index.tsx': USE('net'),
      'app/routes/about.tsx': USE('dgram'),
      'app/routes/inbox/route.tsx': "import { part } from './part.ts'\nexport default part\n",
      'app/routes/inbox/part.ts': USE('zlib'),
      'app/routes/inbox/notes.tsx': USE('vm'),
      'app/routes/docs/index.tsx': USE('v8'),
      'app/routes/.hidden.tsx': USE('tls'),
      'app/other/page.tsx': USE('fs')
    })
    expect(filesOf(found)).toEqual(['app/routes/_index.tsx', 'app/routes/about.tsx', 'app/routes/docs/index.tsx', 'app/routes/inbox/part.ts'])
  })

  it('reads the rootDirectory flatRoutes is given, and does not read a call with an option it cannot apply', async () => {
    const flat = (argument: string): Record<string, string> => ({ ...base, 'app/routes.ts': `import { flatRoutes } from '@react-router/fs-routes'\nexport default flatRoutes(${argument})\n`, 'app/pages/a.tsx': USE('net') })
    expect(filesOf(await detectIn(flat("{ rootDirectory: 'pages' }")))).toEqual(['app/pages/a.tsx'])
    const refused = await detectIn(flat("{ ignoredRouteFiles: ['**/*.test.*'] }"))
    expect(refused.uses).toEqual([])
    expect(refused.warnings.map((warning) => `${warning.file}:${String(warning.line)}`)).toEqual(['app/routes.ts:2'])
  })

  it('says so, at the line of the route it cannot read, when routes.ts computes a file name', async () => {
    const found = await detectIn({ ...base, 'app/routes.ts': "import { route } from '@react-router/dev/routes'\nconst names = ['a', 'b']\nexport default names.map((name) => route(name, `routes/${name}.tsx`))\n", 'app/routes/a.tsx': USE('net') })
    expect(found).toEqual({ ...NOTHING, warnings: [{ kind: 'not-declared', text: words.detectionRoutesUnread('app/routes.ts'), file: 'app/routes.ts', line: 3 }] })
  })

  it('reads the root and the client entry of a project with no routes.ts, and says nothing of it', async () => {
    const found = await detectIn({ ...base, 'app/root.tsx': USE('os') })
    expect(filesOf(found)).toEqual(['app/root.tsx'])
    expect(found.warnings).toEqual([])
  })
})

describe('Gatsby', () => {
  const project = (files: Readonly<Record<string, string>>): Promise<Detection> => detectIn({ 'orivon.json': '{ "framework": "gatsby" }\n', 'package.json': '{ "name": "notes", "dependencies": { "gatsby": "5.16.1" } }\n', ...files })

  it('reads every code file of src/ and gatsby-browser, and none of gatsby-config, gatsby-node, gatsby-ssr, src/api, src/html, a test or a declaration', async () => {
    const found = await project({
      'gatsby-browser.tsx': USE('os'),
      'gatsby-config.ts': USE('path'),
      'gatsby-node.ts': USE('fs'),
      'gatsby-ssr.tsx': USE('stream'),
      'plugins/local/gatsby-browser.js': USE('tls'),
      'plugins/local/gatsby-node.js': USE('http'),
      'src/pages/index.tsx': USE('net'),
      'src/pages/blog/[id].tsx': USE('dgram'),
      'src/templates/post.tsx': USE('zlib'),
      'src/components/Footer.jsx': USE('v8'),
      'src/hooks/use-clock.ts': USE('vm'),
      'src/api/notes.ts': USE('child_process'),
      'src/api/nested/more.js': USE('cluster'),
      'src/html.js': USE('events'),
      'src/pages/index.test.tsx': USE('readline'),
      'src/components/Footer.spec.jsx': USE('repl'),
      'src/__tests__/a.tsx': USE('perf_hooks'),
      'src/gatsby-types.d.ts': USE('url'),
      'src/images/logo.svg': '<svg></svg>\n',
      'public/app.js': USE('querystring'),
      'node_modules/dep/index.js': USE('assert')
    })
    expect(filesOf(found)).toEqual(['gatsby-browser.tsx', 'plugins/local/gatsby-browser.js', 'src/components/Footer.jsx', 'src/hooks/use-clock.ts', 'src/pages/blog/[id].tsx', 'src/pages/index.tsx', 'src/templates/post.tsx'])
  })

  it('leaves out getServerData and config of a page and a template, and what only they use, as Gatsby does before it builds the page', async () => {
    const found = await project({
      'src/pages/a.tsx': [
        "import fs from 'node:fs'",
        "import os from 'node:os'",
        "import { createServer } from 'node:net'",
        'const rows = () => os.cpus()',
        'export const config = () => ({ defer: rows() })',
        "export async function getServerData() { return fs.readFileSync('a') }",
        'export default function A() { createServer(); return null }',
        ''
      ].join('\n'),
      'src/templates/t.tsx': "import zlib from 'node:zlib'\nexport const getServerData = () => zlib\nexport default function T() { return null }\n",
      'src/components/Panel.tsx': "import dgram from 'node:dgram'\nexport const config = { dgram }\n"
    })
    expect(modulesOf(found)).toEqual(['dgram', 'net'])
    expect(filesOf(found)).toEqual(['src/components/Panel.tsx', 'src/pages/a.tsx'])
  })

  it('reads a project with no src/ as one with nothing to read, and says nothing', async () => {
    expect(await project({ 'gatsby-config.ts': USE('fs') })).toEqual(NOTHING)
  })
})

describe('Create React App', () => {
  const project = (files: Readonly<Record<string, string>>): Promise<Detection> => detectIn({ 'orivon.json': '{ "framework": "cra" }\n', 'package.json': '{ "name": "notes", "dependencies": { "react-scripts": "5.0.1" } }\n', ...files })

  it('reads src/index and what it imports, as the Vite rule reads the scripts of index.html, and no file it does not reach', async () => {
    const found = await project({
      'src/index.tsx': "import './App'\nimport './lazy'\n",
      'src/App.tsx': USE('net'),
      'src/lazy.ts': "export const later = () => import('./later')\n",
      'src/later.ts': USE('dgram'),
      'src/setupProxy.js': USE('http'),
      'src/setupTests.ts': USE('zlib'),
      'src/unreached.ts': USE('v8'),
      'public/index.html': '<!doctype html><div id="root"></div>\n'
    })
    expect(filesOf(found)).toEqual(['src/App.tsx', 'src/later.ts'])
  })

  it('takes the entry in the order react-scripts resolves src/index: js before ts and tsx', async () => {
    const found = await project({ 'src/index.tsx': USE('net'), 'src/index.js': USE('dgram'), 'src/index.jsx': USE('tls') })
    expect(filesOf(found)).toEqual(['src/index.js'])
    expect(filesOf(await project({ 'src/index.jsx': USE('tls'), 'src/index.tsx': USE('net') }))).toEqual(['src/index.tsx'])
  })

  it('reads a project with no src/index as one with nothing to read, and says nothing', async () => {
    expect(await project({ 'src/main.tsx': USE('net') })).toEqual(NOTHING)
  })
})

describe('Parcel', () => {
  const PACKAGE = (extra = ''): string => `{ "name": "notes", "dependencies": { "parcel": "2.12.0" }${extra} }\n`
  const project = (files: Readonly<Record<string, string>>, settings = '{ "framework": "parcel" }'): Promise<Detection> => detectIn({ 'orivon.json': `${settings}\n`, 'package.json': PACKAGE(), ...files })
  const page = (script: string): string => `<!doctype html>\n<script type="module" src="${script}"></script>\n`

  it('reads the page the build command names, index.html at the root, its scripts and what they import, and nothing it does not reach', async () => {
    const found = await project({ 'index.html': page('./src/main.ts'), 'src/main.ts': "import './part.ts'\n", 'src/part.ts': USE('net'), 'src/seed.ts': USE('dgram'), 'other.html': page('./src/other.ts'), 'src/other.ts': USE('zlib') })
    expect(filesOf(found)).toEqual(['src/part.ts'])
  })

  it('reads src/index.html when the project has no index.html, as init writes the command', async () => {
    const found = await project({ 'src/index.html': page('main.ts'), 'src/main.ts': USE('net') })
    expect(filesOf(found)).toEqual(['src/main.ts'])
  })

  it('reads each file the command names, whatever flags come with it, a script of any type Parcel bundles, and an address that starts at the project root', async () => {
    const settings = '{ "framework": "parcel", "build": { "command": "parcel build web/app.html web/second.js --public-url ./ --dist-dir out", "output": "out" } }'
    const found = await project({ 'web/app.html': '<!doctype html>\n<script src="/lib/boot.js"></script>\n<script>import "node:tls"</script>\n', 'lib/boot.js': USE('net'), 'web/second.js': USE('dgram'), 'web/unlisted.js': USE('zlib') }, settings)
    expect(filesOf(found)).toEqual(['lib/boot.js', 'web/app.html', 'web/second.js'])
  })

  it('reads the source package.json names, a page or a script, a list of them, and a target\'s own, when the command names none', async () => {
    const own = (extra: string, files: Record<string, string>): Promise<Detection> => detectIn({ 'orivon.json': '{ "framework": "parcel", "build": { "command": "parcel build", "output": "dist" } }\n', 'package.json': PACKAGE(extra), ...files })
    expect(filesOf(await own(', "source": "src/main.ts"', { 'src/main.ts': USE('net'), 'index.html': page('./src/other.ts'), 'src/other.ts': USE('zlib') }))).toEqual(['src/main.ts'])
    expect(filesOf(await own(', "source": ["site/a.html", "src/b.js"]', { 'site/a.html': page('./a.js'), 'site/a.js': USE('net'), 'src/b.js': USE('dgram') }))).toEqual(['site/a.js', 'src/b.js'])
    expect(filesOf(await own(', "targets": { "app": { "source": "src/app.js" }, "types": {} }', { 'src/app.js': USE('tls') }))).toEqual(['src/app.js'])
  })

  it('names the command\'s own files before package.json\'s source', async () => {
    const found = await detectIn({ 'orivon.json': '{ "framework": "parcel" }\n', 'package.json': PACKAGE(', "source": "src/main.ts"'), 'index.html': page('./src/page.ts'), 'src/page.ts': USE('net'), 'src/main.ts': USE('dgram') })
    expect(filesOf(found)).toEqual(['src/page.ts'])
  })

  it('says so, where the pattern is written, when an entry is a pattern', async () => {
    const found = await detectIn({ 'orivon.json': '{ "framework": "parcel", "build": { "command": "parcel build src/*.html", "output": "dist" } }\n', 'package.json': PACKAGE(), 'src/a.html': page('./a.ts'), 'src/a.ts': USE('net') })
    expect(found).toEqual({ ...NOTHING, warnings: [{ kind: 'not-declared', text: words.detectionEntryUnread('src/*.html'), file: 'orivon.json', line: 1 }] })
    const listed = await detectIn({ 'orivon.json': '{ "framework": "parcel", "build": { "command": "parcel build", "output": "dist" } }\n', 'package.json': PACKAGE(',\n  "source": "src/**/*.html"'), 'src/a.html': page('./a.ts') })
    expect(listed.warnings).toEqual([{ kind: 'not-declared', text: words.detectionEntryUnread('src/**/*.html'), file: 'package.json', line: 2 }])
  })

  it('reads a project with no entry at all as one with nothing to read, and says nothing', async () => {
    expect(await project({ 'src/main.ts': USE('net') })).toEqual(NOTHING)
  })
})

describe('what a framework takes out of a module', () => {
  const NAMES = ['loader', 'action']
  const mask = (text: string): string => text.replace(/[^\r\n]/g, ' ')

  it('gives the text itself when the module writes none of the names, and otherwise one of the same length with every line break where it was', () => {
    const plain = "import os from 'node:os'\nexport default function A() { return os }\n"
    expect(withoutExports(plain, 'a.tsx', NAMES)).toBe(plain)
    const text = "import fs from 'node:fs'\n\nexport async function loader() {\n  return fs.readFileSync('a')\n}\nexport default function A() { return <p>a</p> }\n"
    const out = withoutExports(text, 'a.tsx', NAMES)
    expect(out.length).toBe(text.length)
    expect([...out].map((char, index) => (char === '\n' ? index : -1)).filter((index) => index >= 0)).toEqual([...text].map((char, index) => (char === '\n' ? index : -1)).filter((index) => index >= 0))
    expect(out).toBe(`${mask("import fs from 'node:fs'")}\n\n${mask('export async function loader() {')}\n${mask("  return fs.readFileSync('a')")}\n${mask('}')}\nexport default function A() { return <p>a</p> }\n`)
  })

  it('takes one name out of a list of declarators or of an export list, and a property assigned to a name it took out, and keeps the rest', () => {
    const text = [
      'export const first = 1, loader = () => first, last = 3',
      'const kept = () => 1',
      'const dropped = () => 2',
      'export { kept as meta, dropped as action, last as other }',
      'loader.hydrate = true',
      'export default function A() { return null }',
      ''
    ].join('\n')
    expect(withoutExports(text, 'a.tsx', NAMES)).toBe([
      `export const first = 1, ${mask('loader = () => first, ')}last = 3`,
      'const kept = () => 1',
      mask('const dropped = () => 2'),
      `export { kept as meta, ${mask('dropped as action, ')}last as other }`,
      mask('loader.hydrate = true'),
      'export default function A() { return null }',
      ''
    ].join('\n'))
  })

  it('keeps an import a part of the module that stays still binds, and a name that only a type or a property of the same name writes', () => {
    const text = "import { a, b } from './x'\nimport type { T } from './t'\nexport const action = () => a\nexport default function A(props: { b: T }) { return b }\n"
    expect(withoutExports(text, 'a.tsx', NAMES)).toBe(`${text.split('\n')[0]}\n${text.split('\n')[1]}\n${mask(text.split('\n')[2] ?? '')}\n${text.split('\n')[3]}\n`)
  })

  it('reads a JSX module, a TSX module with generics and a plain script by the extension of the file', () => {
    expect(withoutExports('export const loader = () => 1\nexport default () => <p>a</p>\n', 'a.jsx', NAMES)).toBe(`${mask('export const loader = () => 1')}\nexport default () => <p>a</p>\n`)
    expect(withoutExports('export const loader = <T,>(a: T) => a\nexport default () => <p>a</p>\n', 'a.tsx', NAMES)).toBe(`${mask('export const loader = <T,>(a: T) => a')}\nexport default () => <p>a</p>\n`)
    expect(withoutExports('export function action() { return 1 }\nexport const x = 2\n', 'a.js', NAMES)).toBe(`${mask('export function action() { return 1 }')}\nexport const x = 2\n`)
  })
})
