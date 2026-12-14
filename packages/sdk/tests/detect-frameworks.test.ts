// detect() over a project of each framework the pages write their examples in: each example of docs/build/_examples, in
// React, Next, Vue and Svelte and in TypeScript and JavaScript, written to the file its variant names, gives the permissions
// the page shows for it at the line its own text puts each use, and no warning. A project of a framework whose template
// this repository has is that template; another is the smallest project of the framework. Then where each framework starts:
// a Vite project from the module scripts of its index.html, SvelteKit from its routes and not its server files, Next from
// the modules under a 'use client' boundary and not its server components.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import type { Detection } from '../src/detect/types.ts'
import { pageOf, projectOf, templateDir, writeFolder } from './docs-pages-support.ts'

const page = await pageOf('web3sites')

/** `permission value file:line` of each row. */
const rowsOf = (found: Detection): string[] => found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)

/** The files of a template, `node_modules` left out. */
function templateFiles (dir: string): Record<string, string> {
  const files: Record<string, string> = {}
  const visit = (relative: string): void => {
    for (const entry of readdirSync(join(dir, relative), { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue
      const path = relative === '' ? entry.name : `${relative}/${entry.name}`
      if (entry.isDirectory()) visit(path)
      else files[path] = readFileSync(join(dir, path), 'utf8')
    }
  }
  visit('')
  return files
}

const PAGE = (entry: string): string => `<!doctype html>\n<html>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/${entry}"></script>\n  </body>\n</html>\n`
const LAYOUT = 'export default function RootLayout({ children }) {\n  return <html lang="en"><body>{children}</body></html>\n}\n'

/** The smallest project of each framework, in TypeScript (`ts`) or JavaScript, as `init` would set it up. */
const SMALLEST: Readonly<Record<string, (ts: boolean) => Record<string, string>>> = {
  react: (ts) => ({
    'orivon.json': '{ "framework": "react" }\n',
    'package.json': '{ "name": "notes", "dependencies": { "react": "19.2.0", "react-dom": "19.2.0" }, "devDependencies": { "vite": "7.2.0" } }\n',
    'index.html': PAGE(ts ? 'src/main.tsx' : 'src/main.jsx'),
    [ts ? 'src/main.tsx' : 'src/main.jsx']: `import { createRoot } from 'react-dom/client'\nimport App from './App.${ts ? 'tsx' : 'jsx'}'\n\ncreateRoot(document.getElementById('app')${ts ? '!' : ''}).render(<App />)\n`
  }),
  vue: (ts) => ({
    'orivon.json': '{ "framework": "vue" }\n',
    'package.json': '{ "name": "notes", "dependencies": { "vue": "3.5.0" }, "devDependencies": { "vite": "7.2.0" } }\n',
    'index.html': PAGE(ts ? 'src/main.ts' : 'src/main.js'),
    [ts ? 'src/main.ts' : 'src/main.js']: "import { createApp } from 'vue'\nimport App from './App.vue'\n\ncreateApp(App).mount('#app')\n"
  }),
  svelte: (ts) => ({
    'orivon.json': '{ "framework": "svelte" }\n',
    'package.json': '{ "name": "notes", "dependencies": { "svelte": "5.40.0" }, "devDependencies": { "vite": "7.2.0" } }\n',
    'index.html': PAGE(ts ? 'src/main.ts' : 'src/main.js'),
    [ts ? 'src/main.ts' : 'src/main.js']: `import { mount } from 'svelte'\nimport App from './App.svelte'\n\nmount(App, { target: document.getElementById('app')${ts ? '!' : ''} })\n`
  }),
  next: (ts) => ({
    'orivon.json': '{ "framework": "next" }\n',
    'package.json': '{ "name": "notes", "dependencies": { "next": "16.0.0", "react": "19.2.0", "react-dom": "19.2.0" } }\n',
    [ts ? 'next.config.ts' : 'next.config.mjs']: "const config = { output: 'export', images: { unoptimized: true } }\n\nexport default config\n",
    [ts ? 'app/layout.tsx' : 'app/layout.jsx']: ts ? LAYOUT.replace('({ children })', '({ children }: { children: React.ReactNode })') : LAYOUT
  })
}

/** The file a variant is written to in its framework's JavaScript project: React and Next name only their TypeScript file. */
const fileIn = (file: string, ts: boolean): string => (ts ? file : file.replace(/\.tsx$/, '.jsx'))

/** A project of `framework` holding `text` at `file`: its template when this repository has one, else the smallest project. */
function projectWith (framework: string, ts: boolean, file: string, text: string): { dir: string, from: string } {
  const template = templateDir(framework, ts ? 'ts' : 'js')
  const base = existsSync(template) ? templateFiles(template) : SMALLEST[framework]?.(ts)
  if (base === undefined) throw new Error(`no project for ${framework}`)
  return { dir: writeFolder({ ...base, [file]: text }), from: existsSync(template) ? 'its template' : 'the smallest project' }
}

describe('each example of the pages, in each framework and language', () => {
  /** What the page shows for each example: the permissions, each at the line the variant's text first holds `needle`. */
  const EXPECTED: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
    FirstApp: [['net.tcp.listen.local 8080', '.listen(8080']],
    NodeModules: [['fs', "from 'node:fs/promises'"], ['net.tcp.listen.local 8080', '.listen(8080']],
    ElectronModules: []
  }
  /** The lines, read off the page by hand, that the needles must find: the page prints React's two. */
  const LINES: Readonly<Record<string, string>> = {
    'FirstApp react': '11', 'FirstApp next': '13', 'FirstApp vue': '12', 'FirstApp svelte': '11',
    'NodeModules react': '3 14', 'NodeModules next': '5 16', 'NodeModules vue': '4 15', 'NodeModules svelte': '4 14',
    'ElectronModules react': '', 'ElectronModules next': '', 'ElectronModules vue': '', 'ElectronModules svelte': ''
  }
  const printed = page.fences.find((fence) => fence.lang === 'text' && fence.heading === 'Permissions' && fence.body.startsWith('Permissions'))
  const variants = page.fences.flatMap((fence) => (fence.variant === null ? [] : [{ ...fence.variant, body: fence.body }]))
  const cases = variants.flatMap((variant) => (variant.lang === null ? [true, false] : [variant.lang === 'ts']).map((ts) => ({ ...variant, ts, file: fileIn(variant.file, ts) })))

  it('are three examples, each in React, Next, Vue and Svelte, in TypeScript and JavaScript', () => {
    expect(cases.map((one) => `${one.example} ${one.framework} ${one.ts ? 'ts' : 'js'} ${one.file}`).filter((name) => name.startsWith('NodeModules'))).toEqual([
      'NodeModules react ts src/App.tsx', 'NodeModules react js src/App.jsx', 'NodeModules next ts app/page.tsx', 'NodeModules next js app/page.jsx',
      'NodeModules vue ts src/App.vue', 'NodeModules vue js src/App.vue', 'NodeModules svelte ts src/App.svelte', 'NodeModules svelte js src/App.svelte'
    ])
    expect(cases.length).toBe(24)
  })

  for (const one of cases) {
    const wanted = (EXPECTED[one.example] ?? []).map(([permission, needle]) => ({ permission, line: one.body.split('\n').findIndex((line) => line.includes(needle)) + 1 }))
    it(`${one.example} in ${one.framework}, ${one.ts ? 'TypeScript' : 'JavaScript'}, at ${one.file}: the permissions the page shows, each at its line, and no warning`, async () => {
      expect(wanted.map(({ line }) => String(line)).join(' ')).toBe(LINES[`${one.example} ${one.framework}`])
      const { dir } = projectWith(one.framework, one.ts, one.file, one.body)
      const found = await detect(projectOf(dir))
      expect(rowsOf(found)).toEqual(wanted.map(({ permission, line }) => `${permission} ${one.file}:${String(line)}`))
      expect(found.warnings).toEqual([])
      expect(found.uses.length, 'the variant imports a Node or Electron module, so its file is read').toBeGreaterThan(0)
      expect(new Set(found.uses.map((use) => `${use.file} ${use.role} ${String(use.own)}`))).toEqual(new Set([`${one.file} page true`]))
      if (one.example === 'NodeModules') {
        const block = (printed?.body ?? '').split('\n').map((line, index) => (index === 0 ? line : line.replace(/src\/App\.tsx:\d+$/, `${one.file}:${String(wanted[index - 1]?.line)}`)))
        expect(permissionsBlock(found.rows)).toEqual(block)
      }
    })
  }

  it('NodeModules prints the page\'s Permissions block in every framework, its file and line the variant\'s own', async () => {
    expect(printed?.body.split('\n')).toEqual([
      'Permissions',
      '  fs                          keep files in a private folder      src/App.tsx:3',
      '  net.tcp.listen.local 8080   accept connections on this device   src/App.tsx:14'
    ])
    const vue = cases.find((one) => one.example === 'NodeModules' && one.framework === 'vue' && one.ts)
    const found = await detect(projectOf(projectWith('vue', true, 'src/App.vue', vue?.body ?? '').dir))
    expect(permissionsBlock(found.rows)).toEqual([
      'Permissions',
      '  fs                          keep files in a private folder      src/App.vue:4',
      '  net.tcp.listen.local 8080   accept connections on this device   src/App.vue:15'
    ])
  })
})

describe('a Vite project of Vue or Svelte', () => {
  it('reads each component its entries import, a component a component imports too, each use at its line in the file written', async () => {
    const server = '<template>\n  <p>{{ url }}</p>\n</template>\n\n<script setup lang="ts">\nimport http from \'node:http\'\nconst url = \'http://127.0.0.1:9090\'\nhttp.createServer(() => undefined).listen(9090)\n</script>\n'
    const dir = writeFolder({ ...SMALLEST['vue']?.(true), 'src/App.vue': '<template>\n  <Server />\n</template>\n<script setup lang="ts">\nimport Server from \'./components/Server.vue\'\n</script>\n', 'src/components/Server.vue': server, 'src/Unused.vue': '<script setup>\nimport fs from \'node:fs\'\n</script>\n' })
    expect(rowsOf(await detect(projectOf(dir)))).toEqual(['net.tcp.listen.network 9090 src/components/Server.vue:8'])
  })

  it('has a <webview> of a component\'s template as a use of the page, at its line', async () => {
    const dir = writeFolder({ ...SMALLEST['svelte']?.(false), 'src/App.svelte': '<script>\n  let name = $state(\'\')\n</script>\n\n<h1>{name}</h1>\n<webview src="https://app.example.com/"></webview>\n' })
    const found = await detect(projectOf(dir))
    expect(rowsOf(found)).toEqual(['web.embed https://app.example.com src/App.svelte:6'])
  })
})

describe('a SvelteKit project', () => {
  const kit = (extra: Readonly<Record<string, string>>): Record<string, string> => ({
    'package.json': '{ "name": "notes", "devDependencies": { "@sveltejs/kit": "2.48.0", "svelte": "5.40.0", "vite": "7.2.0" } }\n',
    'svelte.config.js': 'export default {}\n',
    'src/app.html': '<!doctype html>\n<html><body>%sveltekit.body%</body></html>\n',
    ...extra
  })

  it('starts from its routes and its hooks that run in the page, never from a +server file, a .server file or a module no route imports', async () => {
    const dir = writeFolder(kit({
      'src/routes/+layout.svelte': '<script>\n  let { children } = $props()\n</script>\n\n{@render children()}\n',
      'src/routes/+page.svelte': '<h1>Notes</h1>\n\n<script lang="ts">\n  import http from \'node:http\'\n  http.createServer(() => undefined).listen(8080)\n</script>\n',
      'src/routes/+page.server.ts': "import fs from 'node:fs'\n\nexport function load () {\n  return { saved: fs.readFileSync('note.txt', 'utf8') }\n}\n",
      'src/routes/+layout.server.js': "import os from 'node:os'\n\nexport const load = () => ({ host: os.hostname() })\n",
      'src/routes/api/+server.ts': "import net from 'node:net'\n\nexport function GET () {\n  net.connect(6697, 'irc.example.com')\n  return new Response('ok')\n}\n",
      'src/routes/about/+page.ts': "import dgram from 'node:dgram'\n\nexport function load () {\n  dgram.createSocket('udp4').bind(5353)\n}\n",
      'src/routes/(app)/blog/+page@.svelte': "<script>\n  import { lookup } from 'node:dns'\n  lookup('example.com', () => undefined)\n</script>\n",
      'src/routes/Card.svelte': "<script>\n  import tls from 'node:tls'\n</script>\n",
      'src/lib/db.server.ts': "import child from 'node:child_process'\n\nexport const run = () => child.spawn('ls')\n",
      'src/hooks.server.ts': "import fs from 'node:fs'\n\nexport const handle = ({ event, resolve }) => resolve(event)\n",
      'src/hooks.client.ts': "import { EventEmitter } from 'node:events'\n\nexport const init = () => new EventEmitter()\n"
    }))
    const found = await detect(projectOf(dir))
    expect([...new Set(found.uses.map((use) => use.file))].sort()).toEqual(['src/hooks.client.ts', 'src/routes/(app)/blog/+page@.svelte', 'src/routes/+page.svelte', 'src/routes/about/+page.ts'])
    expect(rowsOf(found)).toEqual(['net.tcp.listen.network 8080 src/routes/+page.svelte:5', 'net.udp.bind.network 5353 src/routes/about/+page.ts:4'])
    expect(found.warnings).toEqual([])
  })

  it('with no route reads nothing and does not say its framework is unread', async () => {
    expect(await detect(projectOf(writeFolder(kit({}))))).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
  })
})

describe('a Next project', () => {
  const next = (extra: Readonly<Record<string, string>>): Record<string, string> => ({ ...SMALLEST['next']?.(true), ...extra })

  it('starts from each module that opens with \'use client\', and follows what it imports; a server component, a route handler and a module only they import are not read', async () => {
    const dir = writeFolder(next({
      'app/layout.tsx': "import fs from 'node:fs'\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  fs.readFileSync('x')\n  return <html><body>{children}</body></html>\n}\n",
      'app/page.tsx': "import { readFileSync } from 'node:fs'\nimport Notes from '../components/Notes'\nimport { secret } from '../lib/secret'\n\nexport default function Page() {\n  return <Notes saved={readFileSync('note.txt', 'utf8') + secret()} />\n}\n",
      'app/api/route.ts': "import net from 'node:net'\n\nexport function GET () {\n  net.connect(6697, 'irc.example.com')\n  return new Response('ok')\n}\n",
      'components/Notes.tsx': "/* The notes, in the page */\n\"use client\";\n\nimport { start } from '../lib/server'\n\nexport default function Notes({ saved }: { saved: string }) {\n  start()\n  return <p>{saved}</p>\n}\n",
      'components/Strict.tsx': "// strict too\n'use strict'\n'use client'\nimport fs from 'node:fs/promises'\n\nexport const save = (text: string) => fs.writeFile('note.txt', text)\n",
      'components/Late.tsx': "import os from 'node:os'\n'use client'\n\nexport const host = () => os.hostname()\n",
      'components/Said.tsx': "const mode = 'use client'\nimport tls from 'node:tls'\n\nexport const said = () => tls.connect(443, 'example.com') && mode\n",
      'lib/server.ts': "import http from 'node:http'\n\nexport function start () {\n  http.createServer(() => undefined).listen(8080)\n}\n",
      'lib/secret.ts': "import dgram from 'node:dgram'\n\nexport const secret = () => String(dgram.createSocket('udp4'))\n",
      'out/_next/page.js': "'use client'\nimport fs from 'node:fs'\nfs.readFileSync('x')\n",
      '.next/server/page.js': "'use client'\nimport fs from 'node:fs'\nfs.readFileSync('x')\n",
      'node_modules/widget/index.js': "'use client'\nimport fs from 'node:fs'\nfs.readFileSync('x')\n"
    }))
    const found = await detect(projectOf(dir))
    expect([...new Set(found.uses.map((use) => use.file))].sort()).toEqual(['components/Strict.tsx', 'lib/server.ts'])
    expect(rowsOf(found)).toEqual(['fs components/Strict.tsx:4', 'net.tcp.listen.network 8080 lib/server.ts:4'])
    expect(found.warnings).toEqual([])
  })

  it('with no client module reads nothing and does not say its framework is unread', async () => {
    const dir = writeFolder(next({ 'app/page.tsx': "import fs from 'node:fs'\n\nexport default function Page() {\n  return <p>{fs.readFileSync('note.txt', 'utf8')}</p>\n}\n" }))
    expect(await detect(projectOf(dir))).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [] })
  })
})
