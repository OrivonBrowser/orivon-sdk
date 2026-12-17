// detect() over a Nuxt, an Astro and an Angular project. The first example of the Web3sites page, written as each framework writes
// a page (a Nuxt component, an Astro page's script, an Angular component), gives the page's Permissions block at the file and
// line of its own code: the fixtures hold the golden. What a framework runs elsewhere than in the page is not read: Nuxt's
// server folder and server components, the frontmatter of an Astro file and a component it renders with no client directive, a
// file of an Angular app that main.ts does not reach. Then where each framework starts: Nuxt from every code file of its source
// folder, Astro from every script of every .astro file and the components it hydrates, Angular from the entry angular.json names.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import type { Detection } from '../src/detect/types.ts'
import { pageOf, projectOf, writeFolder } from './docs-pages-support.ts'

const FIXTURES = fileURLToPath(new URL('./fixtures/detect/', import.meta.url))
const copies: string[] = []
afterAll(() => { for (const folder of copies.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** The files, project-relative, that hold a use of Node's or Electron's modules, in order. */
const filesOf = (found: Detection): string[] => [...new Set(found.uses.map((use) => use.file))].sort()

/** A fixture's folder copied to a new one, since detection keeps its cache in the project's folder. */
function copyOf (name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-detect-fw-'))
  copies.push(dir)
  cpSync(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

const detectIn = (files: Readonly<Record<string, string>>): Promise<Detection> => detect(projectOf(writeFolder(files)))
const PACKAGE = (framework: string): string => `{ "name": "notes", "dependencies": { ${framework} } }\n`
const USE = (module: string): string => `import x from 'node:${module}'\nexport const used = x\n`

describe.each([
  { name: 'nuxt-first', framework: 'Nuxt', file: 'app/components/ServerExample.client.vue', reads: ['app/components/ServerExample.client.vue'] },
  { name: 'astro-first', framework: 'Astro', file: 'src/pages/index.astro', reads: ['src/pages/index.astro'] },
  { name: 'angular-first', framework: 'Angular', file: 'src/app/app.ts', reads: ['src/app/app.ts'] }
])('the first example in $framework', ({ name, file, reads }) => {
  it('gives the Permissions block of the page at its own file and line, byte for byte the golden, and no warning', async () => {
    const found = await detect(projectOf(copyOf(name)))
    expect(permissionsBlock(found.rows)).toEqual(readFileSync(join(FIXTURES, name, 'permissions.golden'), 'utf8').trimEnd().split('\n'))
    expect(found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}`)).toEqual([`net.tcp.listen.local 8080 ${file}`])
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080'] } } } })
    expect(found.warnings).toEqual([])
    expect(filesOf(found), 'only the code that runs in the page is read').toEqual(reads)
  })
})

describe('Nuxt', () => {
  it('has the page\'s Vue example as its component, so the fixture changes when the page does', async () => {
    const page = await pageOf('web3sites')
    const variant = page.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === 'vue' && fence.variant.lang === 'ts')
    expect(readFileSync(join(FIXTURES, 'nuxt-first/app/components/ServerExample.client.vue'), 'utf8').trimEnd()).toBe(variant?.body.trimEnd())
  })

  const code = { 'orivon.json': '{ "framework": "nuxt" }\n', 'package.json': PACKAGE('"nuxt": "4.7.1"'), 'nuxt.config.ts': "import fs from 'node:fs'\nexport default defineNuxtConfig({})\n" }

  it('reads every code file of app/, one nothing imports (Nuxt imports components, composables and plugins by their place) and a .client part included, and no server file', async () => {
    const found = await detectIn({
      ...code,
      'app/app.vue': '<template><Gauge /></template>\n',
      'app/pages/index.vue': '<script setup>\nimport os from \'node:os\'\n</script>\n',
      'app/components/Gauge.vue': '<script setup lang="ts">\nimport net from \'node:net\'\n</script>\n',
      'app/composables/useClock.ts': USE('dgram'),
      'app/plugins/boot.client.ts': USE('tls'),
      'app/plugins/db.server.ts': USE('child_process'),
      'app/components/Panel.server.vue': '<script setup>\nimport fs from \'node:fs\'\n</script>\n',
      'app/types.d.ts': USE('http'),
      'app/utils/clock.test.ts': USE('zlib'),
      'server/api/notes.get.ts': USE('http2'),
      'modules/own.ts': USE('v8'),
      'public/script.js': USE('vm'),
      '.nuxt/imports.d.ts': USE('url'),
      'node_modules/lib/index.js': USE('path')
    })
    expect(filesOf(found)).toEqual(['app/components/Gauge.vue', 'app/composables/useClock.ts', 'app/pages/index.vue', 'app/plugins/boot.client.ts'])
  })

  it('reads the folder srcDir names in nuxt.config, and no longer app/', async () => {
    const found = await detectIn({ ...code, 'nuxt.config.ts': "export default defineNuxtConfig({ nitro: { srcDir: 'api' }, srcDir: 'src/' })\n", 'src/app.vue': '<script setup>\nimport os from \'node:os\'\n</script>\n', 'app/other.vue': '<script setup>\nimport fs from \'node:fs\'\n</script>\n', 'api/handler.ts': USE('net') })
    expect(filesOf(found)).toEqual(['src/app.vue'])
  })

  it('reads the project folder when it holds no app/, but only what Nuxt runs in the page: its pages, components, composables, layouts, middleware, plugins and utils, app.vue, error.vue and app.config', async () => {
    const found = await detectIn({
      ...code,
      'app.vue': '<script setup>\nimport os from \'node:os\'\n</script>\n',
      'error.vue': '<script setup>\nimport net from \'node:net\'\n</script>\n',
      'app.config.ts': USE('dgram'),
      'pages/index.vue': '<script setup>\nimport tls from \'node:tls\'\n</script>\n',
      'components/A.vue': '<script setup>\nimport zlib from \'node:zlib\'\n</script>\n',
      'composables/b.ts': USE('v8'),
      'layouts/default.vue': '<script setup>\nimport vm from \'node:vm\'\n</script>\n',
      'middleware/c.ts': USE('url'),
      'plugins/d.ts': USE('path'),
      'utils/e.ts': USE('readline'),
      'server/api/x.ts': USE('http'),
      'modules/m.ts': USE('http2'),
      'scripts/seed.ts': USE('child_process'),
      'public/f.js': USE('crypto')
    })
    expect(filesOf(found)).toEqual(['app.config.ts', 'app.vue', 'components/A.vue', 'composables/b.ts', 'error.vue', 'layouts/default.vue', 'middleware/c.ts', 'pages/index.vue', 'plugins/d.ts', 'utils/e.ts'])
  })

  it('follows what a file imports as it does for any project: a package a component imports, a file outside the source folder it names', async () => {
    const found = await detectIn({ ...code, 'app/app.vue': '<script setup>\nimport { load } from \'../shared/load.ts\'\n</script>\n', 'shared/load.ts': USE('net') })
    expect(filesOf(found)).toEqual(['shared/load.ts'])
  })
})

describe('Astro', () => {
  const project = (files: Readonly<Record<string, string>>): Promise<Detection> => detectIn({ 'orivon.json': '{ "framework": "astro" }\n', 'package.json': PACKAGE('"astro": "7.5.2", "vue": "3.5.0"'), ...files })
  const page = [
    '---',
    "import Layout from '../layouts/Layout.astro'",
    "import Server from '../components/Server.vue'",
    "import Static from '../components/Static.vue'",
    "import Late from '../components/Late.vue'",
    "import { homedir } from 'node:os'",
    'const items = [1, 2]',
    '---',
    '<Layout>',
    '  <Server client:load />',
    '  <Static />',
    '  {items.map(() => <Late client:visible />)}',
    '  <script>',
    "    import '../scripts/client.ts'",
    '  </script>',
    '  <script is:inline>',
    "    const dns = require('node:dns')",
    '  </script>',
    '  <script type="application/json">{ "import": "node:tls" }</script>',
    '  <!-- <script>import fs from \'node:fs\'</script> -->',
    '</Layout>',
    ''
  ].join('\n')
  const files = {
    'src/pages/index.astro': page,
    'src/layouts/Layout.astro': '---\n---\n<html><body><slot /><script>\n  import zlib from \'node:zlib\'\n  zlib.gzipSync(\'x\')\n</script></body></html>\n',
    'src/components/Server.vue': '<script setup>\nimport net from \'node:net\'\n</script>\n',
    'src/components/Static.vue': '<script setup>\nimport fs from \'node:fs\'\n</script>\n',
    'src/components/Late.vue': '<script setup>\nimport tls from \'node:tls\'\n</script>\n',
    'src/scripts/client.ts': USE('dgram'),
    'src/pages/api/notes.json.ts': USE('v8')
  }

  it('reads every script of every .astro file, and each component a file hydrates with a client directive, where it is written', async () => {
    const found = await project(files)
    expect(filesOf(found)).toEqual(['src/components/Late.vue', 'src/components/Server.vue', 'src/layouts/Layout.astro', 'src/pages/index.astro', 'src/scripts/client.ts'])
    expect(found.uses.filter((use) => use.file === 'src/pages/index.astro').map((use) => `${use.module} ${String(use.line)}`), 'the inline script is read, the JSON one and the comment are not').toEqual(['dns 17'])
  })

  it('reads nothing of the frontmatter, which runs while the site is built: a Node import there adds no permission and no use', async () => {
    const found = await project({ 'src/pages/index.astro': "---\nimport { readFileSync } from 'node:fs'\nconst title = readFileSync('package.json', 'utf8')\n---\n<h1>{title}</h1>\n" })
    expect(found).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
  })

  it('keeps the line and the column of the file written, and the line of a script after the frontmatter', async () => {
    const found = await project({ 'src/pages/index.astro': "---\nconst a = 1\n---\n<p>x</p>\n<script>\n  import fs from 'node:fs'\n  fs.existsSync('a')\n</script>\n" })
    expect(found.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['fs src/pages/index.astro:6'])
  })

  it('reads a file with no frontmatter, and one whose script holds an expression a template would', async () => {
    const found = await project({ 'src/components/Plain.astro': "<div>{'<script>'}</div>\n<script>\n  import fs from 'node:fs'\n</script>\n" })
    expect(filesOf(found)).toEqual(['src/components/Plain.astro'])
  })

  it('reads a project with no .astro file as one with nothing to read', async () => {
    expect(await project({ 'src/pages/index.md': '# Notes\n' })).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
  })
})

describe('Angular', () => {
  const app = (files: Readonly<Record<string, string>>): Promise<Detection> => detectIn({ 'orivon.json': '{ "framework": "angular" }\n', 'package.json': PACKAGE('"@angular/core": "22.3.3"'), ...files })
  const main = "import { bootstrapApplication } from '@angular/platform-browser'\nimport { App } from './app/app'\nbootstrapApplication(App)\n"
  const routes = "export const routes = [{ path: 'lazy', loadComponent: () => import('./lazy') }]\n"

  it('reads from src/main.ts as the Vite rule crawls: what it imports, a route loaded later included, and no file it does not reach', async () => {
    const found = await app({ 'src/main.ts': `${main}import './app/routes'\n`, 'src/app/app.ts': USE('net'), 'src/app/routes.ts': routes, 'src/app/lazy.ts': USE('dgram'), 'src/app/unused.ts': USE('fs') })
    expect(filesOf(found)).toEqual(['src/app/app.ts', 'src/app/lazy.ts'])
  })

  it('reads the entry angular.json names for each project, `browser` or the older `main`', async () => {
    const json = { version: 1, projects: { shop: { architect: { build: { options: { browser: 'projects/shop/src/main.ts' } } } }, admin: { architect: { build: { options: { main: 'projects/admin/src/main.ts' } } } }, lib: { architect: { build: { options: {} } } } } }
    const found = await app({ 'angular.json': JSON.stringify(json), 'projects/shop/src/main.ts': USE('net'), 'projects/admin/src/main.ts': USE('dgram'), 'src/main.ts': USE('fs') })
    expect(filesOf(found)).toEqual(['projects/admin/src/main.ts', 'projects/shop/src/main.ts'])
  })

  it('reads src/main.ts when angular.json is missing, does not read, or names no entry', async () => {
    expect(filesOf(await app({ 'src/main.ts': USE('net') }))).toEqual(['src/main.ts'])
    expect(filesOf(await app({ 'angular.json': '{ not json', 'src/main.ts': USE('net') }))).toEqual(['src/main.ts'])
    expect(filesOf(await app({ 'angular.json': '{ "projects": {} }', 'src/main.ts': USE('net') }))).toEqual(['src/main.ts'])
  })

  it('has nothing to read, and says nothing, when there is no entry', async () => {
    expect(await app({ 'src/other.ts': USE('net') })).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
  })
})
