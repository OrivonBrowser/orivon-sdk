// docs/build/web3sites.mdx held to the SDK, one row for each promise: the command lines, the `orivon.json` blocks, the printed blocks,
// the thirteen permissions, what detection cannot see, the manifest metadata, and the three examples in each framework.
import { chmodSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, vi } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { atPath, brokenLinks, compilerIssues, fits, manifestKeys, reportMemberRows, schemaIssues, supportData, withShim } from './docs-pages-checks.ts'
import { CANNOT_SEE, PERMISSIONS, reactProject, reportSite } from './docs-pages-fixtures.ts'
import { at, atPort, blockAfter, rowAt, commandTable, composed, detected, fails, holds, pageOf, plainSite, projectOf, runCli, servedAt, startOutput, templateWith, treeOf, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'
import { orivon } from '../src/adapters/vite-plugin.ts'
import { loadProject, makingOf } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { shimRoot } from '../src/shim-location.ts'

const page = await pageOf('web3sites')
const code = (cell: string | undefined): string => (cell ?? '').replace(/^`|`$/g, '')
const tableOf = (header: string) => {
  const found = page.tables.find((table) => table.header[0] === header)
  if (found === undefined) throw new Error(`web3sites.mdx has no table headed ${header}`)
  return found
}
const blockOf = (lang: string, heading: string, first: string) => {
  const found = page.fences.find((fence) => fence.lang === lang && fence.heading === heading && fence.body.startsWith(first))
  if (found === undefined) throw new Error(`web3sites.mdx has no ${lang} block under ${heading} that starts ${first}`)
  return found
}

describe('the command lines', () => {
  const lines = [
    ...page.fences.filter((fence) => fence.lang === 'bash').flatMap((fence) => fence.body.split('\n').map((line, index) => ({ line, place: `${at(fence)}+${String(index)}` }))),
    ...page.inlineCode.map((span) => ({ line: span.text, place: at(span) }))
  ].filter(({ line }) => line.startsWith('npx orivon-sdk'))

  holds('are the four the page has: init, start, build and init --desktop', () => {
    expect(lines.map(({ line }) => line)).toEqual(['npx orivon-sdk init', 'npx orivon-sdk start', 'npx orivon-sdk build', 'npx orivon-sdk init --desktop'])
  })

  for (const { line, place } of lines) {
    holds(`${place} \`${line}\` is a command line the command table takes`, async () => {
      const parsed = await (await commandTable())(line.replace(/^npx orivon-sdk\s+/, '').split(/\s+/))
      expect(parsed).toEqual({ ok: true, message: '' })
    })
  }
})

describe('the orivon.json blocks', () => {
  for (const fence of page.fences.filter((candidate) => candidate.title === 'orivon.json')) {
    holds(`${at(fence)} loads, and composes a manifest the manifest schema accepts`, () => {
      const dir = writeFolder({ 'orivon.json': fence.body, 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n' })
      const loaded = loadProject(dir)
      expect(loaded.findings.filter((finding) => finding.level === 'problem')).toEqual([])
      const manifest = composeManifest(projectOf(dir), { uses: [], rows: [], capabilities: {}, warnings: [] })
      expect(manifest.problems.filter((finding) => finding.level === 'problem')).toEqual([])
      expect(schemaIssues(manifest.manifest as unknown as Record<string, unknown>)).toEqual([])
    })
  }
})

describe('the printed blocks', () => {
  const nodeExample = page.fences.filter((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework === 'react')[0]
  const reactSite = (): Record<string, string> => ({ ...plainSite("import './App.tsx'\n", 'src/main.ts'), 'src/App.tsx': nodeExample?.body ?? '' })

  holds(`${at(blockOf('text', 'Your first Web3site', 'Web3site ready'))} \`start\` prints the ready line alone on its line, with the address it listens on`, async () => {
    const { lines, port } = await startOutput(reactSite())
    const ready = blockOf('text', 'Your first Web3site', 'Web3site ready').body
    expect(lines.filter((line) => line.startsWith('Web3site ready'))).toEqual([atPort(ready, port)])
  })

  holds(`${at(blockOf('text', 'Permissions', 'Permissions'))} \`start\` prints the Permissions block of the React example, byte for byte`, async () => {
    const { text, port } = await startOutput(reactSite())
    expect(blockAfter(text, 'Permissions')).toBe(atPort(blockOf('text', 'Permissions', 'Permissions').body, port))
  })

  holds(`${at(blockOf('text', 'What start and build tell you', 'Node and Electron support'))} \`start\` prints the support report of the four calls, byte for byte`, async () => {
    const { text } = await startOutput(reportSite())
    expect(blockAfter(text, 'Node and Electron support')).toBe(blockOf('text', 'What start and build tell you', 'Node and Electron support').body)
  })
})

describe('the thirteen permissions', () => {
  const table = tableOf('Permission')

  holds(`${at(table)} are thirteen, and the ones this suite has a fixture for`, () => {
    expect(table.rows.map((row) => code(row[0]))).toEqual(Object.keys(PERMISSIONS))
  })

  holds(`${at(table)} are written as capabilities the manifest schema accepts`, () => {
    for (const row of table.rows) {
      const value = JSON.parse(code(row[1])) as unknown
      expect(schemaIssues({ capabilities: atPath(code(row[0]), value) }), code(row[0])).toEqual([])
    }
  })

  /**
   * The rows whose Detected column says a listen and a bind are declared always under `local`: detection declares one on no
   * host, as the fixture's, or on every interface under `network`, the key Orivon asks the person for and its refusal names.
   */
  const UNDER_NETWORK = new Set(['net.tcp.listen', 'net.udp.bind'])
  for (const [index, row] of table.rows.entries()) {
    const name = code(row[0])
    const fixture = PERMISSIONS[name]
    const mark = UNDER_NETWORK.has(name) ? fails : holds
    mark(`${rowAt(table, index)} ${name} is detected as the table says (${row[3] ?? ''}), in the shape it is written`, async () => {
      if (fixture === undefined) throw new Error(`no fixture for ${name}`)
      const found = await detected(plainSite(fixture.code, fixture.script))
      const wanted = fixture.value === undefined ? undefined : atPath(name, fixture.value)
      if (wanted === undefined) {
        expect(found.capabilities, `${fixture.control ?? 'a control'} is detected, so detection ran`).toHaveProperty(fixture.control ?? '')
        expect(found.capabilities, name).not.toHaveProperty(name.split('.')[0] as string)
      } else {
        expect(found.capabilities, name).toMatchObject(wanted)
        expect(fits(atPath(name, fixture.value), atPath(name, JSON.parse(code(row[1])) as unknown)), `${name} written as the table has it`).toBe(true)
      }
      if (fixture.hidden !== undefined) expect((await detected(plainSite(fixture.hidden))).capabilities, `${name} with values not in the code`).not.toMatchObject(wanted ?? {})
    })
  }
})

describe('a network pattern', () => {
  const span = (text: string) => page.inlineCode.find((candidate) => candidate.text === text) ?? tableOf('Permission')
  const issues = (capabilities: Record<string, unknown>): string[] => schemaIssues({ capabilities })
  const connect = (...patterns: string[]): Record<string, unknown> => ({ net: { https: { connect: patterns } } })
  const listen = (reach: string, ...ports: string[]): Record<string, unknown> => ({ net: { tcp: { listen: { [reach]: ports } } } })

  holds(`${at(span('*.example.com'))} the host is a name, an address or *, and the manifest schema takes each`, () => {
    expect(issues(connect('api.example.com:443', '93.184.216.34:443', '*:443'))).toEqual([])
  })

  holds(`${at(span('6660-6699'))} the port is one number, a range, or *, and the manifest schema takes each`, () => {
    expect(issues(connect('irc.libera.chat:6697', 'irc.libera.chat:6660-6699', 'irc.libera.chat:*'))).toEqual([])
  })

  holds(`${at(span('127.0.0.1:6697'))} an address is named as host:port, and the manifest schema takes it`, () => {
    expect(issues(connect('127.0.0.1:6697'))).toEqual([])
  })

  holds(`${at(span('local'))} a server listens under local or under network, and the manifest schema takes each`, () => {
    expect(issues(listen('local', '1024', '8080'))).toEqual([])
    expect(issues(listen('network', '8080'))).toEqual([])
  })
})

describe('what detection cannot see', () => {
  const table = tableOf('In your code')

  holds(`${at(table)} are six, in the order this suite's fixtures have them`, () => {
    expect(table.rows.length).toBe(CANNOT_SEE.length)
  })

  for (const [index, row] of table.rows.entries()) {
    const fixture = CANNOT_SEE[index]
    // A server the local network should reach, on every interface, is declared under `network`: there is nothing to warn of.
    const mark = fixture?.kind === 'network-reach' ? fails : holds
    mark(`${rowAt(table, index)} ${row[0] ?? ''}: detection warns with the kind '${fixture?.kind ?? ''}' and names the line`, async () => {
      if (fixture === undefined) throw new Error('no fixture')
      const found = await detected(plainSite(fixture.code, 'main.js', fixture.extra))
      const warning = found.warnings.find((candidate) => candidate.kind === fixture.kind)
      expect(warning, fixture.kind).toMatchObject({ file: 'main.js', line: expect.any(Number) })
    })
  }
})

describe('adding permissions and turning detection off', () => {
  const site = (config: string): Record<string, string> => ({ ...plainSite("import net from 'node:net'\nimport fs from 'node:fs'\nimport http from 'node:http'\nfs.existsSync('a')\nnet.connect(6667, 'irc.libera.chat')\nhttp.createServer(() => undefined).listen(8080)\n"), 'orivon.json': config })
  const added = blockOf('json', 'Add permissions yourself', '{')
  const off = blockOf('json', 'Turn detection off', '{')

  holds(`${at(added)} orivon-sdk merges the file with what it detects, and where both name the same permission the file wins`, async () => {
    const project = projectOf(writeFolder(site(added.body)))
    const { manifest } = composeManifest(project, await detect(project))
    expect(manifest.capabilities).toEqual({ net: { tcp: { connect: ['*:6697'], listen: { network: ['8080'] } } }, fs: { quotaBytes: 1073741824 } })
  })

  holds(`${at(off)} with detectPermissions false the manifest holds what the file declares, and each detected use it does not declare is a warning with its line`, async () => {
    const project = projectOf(writeFolder(site(off.body)))
    const { manifest, problems } = composeManifest(project, await detect(project))
    expect(manifest.capabilities).toEqual({})
    expect(problems.filter((finding) => finding.level === 'warning').map((finding) => finding.file)).toEqual(expect.arrayContaining([expect.stringMatching(/^main\.js:\d+$/)]))
  })
})

describe('what init, start and build do', () => {
  const heading = (text: string) => page.headings.find((candidate) => candidate.text === text) ?? tableOf('Field')
  const firstApp = page.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === 'react')?.body ?? ''
  const react = (): Record<string, string> => ({ ...plainSite("import './App.tsx'\n", 'src/main.ts'), 'src/App.tsx': firstApp, 'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { react: '19.0.0', 'react-dom': '19.0.0' } }), 'orivon.json': '{}' })

  holds(`${at(heading('Your first Web3site'))} \`start\` already knows your framework from \`init\`: init writes it to orivon.json`, async () => {
    const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }), 'package-lock.json': '{}\n' })
    const bin = writeFolder({ npm: '#!/bin/sh\nexit 0\n' })
    chmodSync(join(bin, 'npm'), 0o755)
    vi.stubEnv('PATH', `${bin}:${dirname(process.execPath)}`)
    try {
      expect((await runCli(dir, ['init', '--yes'])).code).toBe(0)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(JSON.parse(treeOf(dir)['orivon.json'] ?? 'null')).toEqual({ framework: 'react' })
    const loaded = loadProject(dir)
    expect(loaded.findings).toEqual([])
    expect(makingOf(loaded.project as Project)?.maker).toBe('vite')
  })

  holds(`${at(heading('Permissions'))} \`start\` serves the manifest it works out at /.well-known/orivon.json`, async () => {
    const answer = await servedAt(react(), '/.well-known/orivon.json')
    expect(answer.status).toBe(200)
    expect(JSON.parse(answer.text)).toMatchObject({ capabilities: { net: { tcp: { listen: { local: ['8080'] } } } } })
  })

  holds(`${at(heading('Permissions'))} Orivon reads the manifest before any of your code runs: the page \`start\` serves for the first example names the manifest and waits for the grant ahead of every script of the site`, async () => {
    const answer = await servedAt(react(), '/')
    expect(answer.status).toBe(200)
    const tags = [...answer.text.matchAll(/<(?:script|link)\b[^>]*>/g)].map((found) => found[0])
    const link = tags.findIndex((tag) => tag.startsWith('<link rel="orivon-manifest"'))
    const gate = tags.findIndex((tag) => /^<script src="[^"]*orivon-gate\/gate\.js"[^>]* data-wait="grant"/.test(tag))
    const own = tags.map((tag, index) => ({ tag, index })).filter(({ tag }) => tag.startsWith('<script') && !/orivon-gate\/|orivon-start\/wait\//.test(tag))
    expect(link, 'the link Orivon finds the manifest by').toBeGreaterThan(-1)
    expect(gate, 'the tag that holds the page in Orivon until the person has answered').toBeGreaterThan(link)
    expect(own.length).toBeGreaterThan(0)
    for (const script of own) expect(script.index, script.tag).toBeGreaterThan(gate)
  })

  holds(`${at(heading('Your first Web3site'))} \`build\` compiles the site into dist, with the permissions manifest and the hash tree of its files`, withShim('aliases', async () => {
    const dir = writeFolderWithVite(reactProject(firstApp))
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const dist = treeOf(join(dir, 'dist'))
    const files = Object.keys(dist)
    const [manifestFile, treeFile] = ['.well-known/orivon.json', '.well-known/orivon-ddoc.json']
    expect(files).toEqual(expect.arrayContaining(['index.html', manifestFile, treeFile]))
    expect(files.filter((file) => /\.tsx?$/.test(file)), 'no source is left uncompiled').toEqual([])
    expect(files.some((file) => file.endsWith('.js') && dist[file]?.includes('.listen(8080') === true), 'the example is compiled into a script').toBe(true)
    const manifest = JSON.parse(dist[manifestFile] ?? 'null') as { capabilities: unknown, assets: string[] }
    expect(manifest.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080'] } } } })
    expect([...manifest.assets].sort()).toEqual(files.filter((file) => !['index.html', manifestFile, treeFile].includes(file)).sort())
    const tree = JSON.parse(dist[treeFile] ?? 'null') as { bundleHash: string, leaves: Record<string, string> }
    expect(tree.bundleHash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(Object.keys(tree.leaves).sort()).toEqual(files.filter((file) => file !== treeFile).map((file) => `/${file}`).sort())
  }))

  const fewest = page.inlineCode.find((code) => code.text === 'dist/' && code.heading === 'Your first Web3site')
  holds(`${fewest === undefined ? heading('Your first Web3site').file : at(fewest)} \`build\` writes as few files as possible: a page whose script imports a Node module and a file of its own ships one script, the bundle, and not the files it was made from`, async () => {
    const dir = writeFolder({
      ...plainSite("import { join } from 'node:path'\nimport { label } from './label.js'\ndocument.title = label(join('a', 'b'))\n"),
      'label.js': 'export const label = (text) => `Notes: ${text}`\n'
    })
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    expect(Object.keys(treeOf(join(dir, 'dist'))).filter((path) => path.endsWith('.js') && !path.startsWith('orivon-gate/'))).toEqual([expect.stringMatching(/^main\.[0-9a-f]{8}\.js$/)])
  })
})

describe('init --desktop', () => {
  const command = page.inlineCode.find((span) => span.text === 'npx orivon-sdk init --desktop')
  if (command === undefined) throw new Error('web3sites.mdx has no `npx orivon-sdk init --desktop`')
  const settings = page.links.find((link) => link.target === '#node-in-your-components' && link.line === command.line + 1)
  if (settings === undefined) throw new Error('web3sites.mdx has no sentence about the build settings under the one that names init --desktop')

  /** `init --desktop --yes` in the page's own folder, as `npm install orivon-sdk` leaves it; the files it wrote. */
  async function written (): Promise<Record<string, string>> {
    const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }), 'package-lock.json': '{}\n' })
    const bin = writeFolder({ npm: '#!/bin/sh\nexit 0\n' })
    chmodSync(join(bin, 'npm'), 0o755)
    vi.stubEnv('PATH', `${bin}:${dirname(process.execPath)}`)
    try {
      expect((await runCli(dir, ['init', '--desktop', '--yes'])).code).toBe(0)
    } finally {
      vi.unstubAllEnvs()
    }
    const loaded = loadProject(dir)
    expect(loaded.findings).toEqual([])
    expect(makingOf(loaded.project as Project)?.maker, 'in Orivon the project is made as an Electron app is').toBe('electron')
    return treeOf(dir)
  }

  holds(`${at(command)} \`init --desktop\` makes the Web3site a desktop app as well: a main file Electron starts, the script that runs it, electron pinned, and the same main file in orivon.json`, async () => {
    const tree = await written()
    const pkg = JSON.parse(tree['package.json'] ?? 'null') as { main: string, scripts: Record<string, string>, devDependencies: Record<string, string> }
    expect(pkg.main).toBe('main.cjs')
    expect(tree['main.cjs']).toMatch(/new BrowserWindow\(/)
    expect(tree['main.cjs']).toMatch(/nodeIntegration: true,\n\s+contextIsolation: false/)
    expect(pkg.scripts['desktop']).toBe('electron .')
    expect(pkg.devDependencies['electron']).toMatch(/^\d+\.\d+\.\d+$/)
    expect(JSON.parse(tree['orivon.json'] ?? 'null')).toEqual({ framework: 'react', electron: { main: 'main.cjs', page: 'dist/index.html', build: 'npm run desktop:build', start: 'npm run desktop:dev' } })
    // Still the Web3site the first section of the page wrote: its files are there, the two commands unchanged.
    expect(Object.keys(tree)).toEqual(expect.arrayContaining(['index.html', 'src/App.tsx', 'src/main.tsx', 'vite.config.ts']))
    expect(pkg.scripts).toMatchObject({ start: 'orivon-sdk start', build: 'orivon-sdk build' })
  })

  holds(`${at(settings)} it writes the build settings, with which each module the Node in your components example imports is asked for when the page runs, by the name the component wrote, in each framework`, async () => {
    const tree = await written()
    expect((JSON.parse(tree['package.json'] ?? 'null') as { scripts: Record<string, string> }).scripts['desktop:build']).toBe('vite build --config vite.desktop.config.ts')
    expect(tree['vite.desktop.config.ts']).toContain("import config from './vite.config.ts'")
    expect(tree['vite.desktop.config.ts']).toContain("base: './'")
    expect(tree['vite.desktop.config.ts']).toContain('plugins: [orivon({ desktop: true })]')
    const plugin = orivon({ shim: shimRoot(), desktop: true })
    const examples = page.fences.filter((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework !== 'next')
    expect(examples.map((fence) => fence.variant?.framework)).toEqual(expect.arrayContaining(['react', 'vue', 'svelte']))
    for (const fence of examples) {
      const imports = [...fence.body.matchAll(/^\s*import (?:(\w+)|\{([^}]+)\}) from '(node:[^']+)'/gm)]
      expect(imports.map((found) => found[3]), at(fence)).toEqual(['node:http', 'node:fs/promises'])
      for (const [, whole, names, specifier] of imports) {
        const id = plugin.resolveId.call(undefined, specifier as string, '/site/src/App.tsx', {})
        expect(id, `${at(fence)} ${specifier as string}`).toMatch(/^\0/)
        const text = plugin.load?.call(undefined, id as string) ?? ''
        expect(text, at(fence)).toContain(`load(${JSON.stringify(specifier)})`)
        if (whole !== undefined) expect(text, at(fence)).toMatch(/^export default /m)
        for (const name of (names ?? '').split(',').map((one) => one.trim()).filter((one) => one !== '')) expect(text, `${at(fence)} ${name}`).toContain(`export const ${name} = `)
      }
    }
  })
})

describe('the manifest metadata', () => {
  const table = tableOf('Field')
  const SAMPLES: Readonly<Record<string, unknown>> = { name: 'Acme shop', version: '2.0.0', domain: 'freetube.orivonstack.eth', consentGranularity: 'per-capability', crossOriginIsolated: true }

  holds(`${at(table)} the keys the table lists are the manifest's, and identifyAsElectron`, () => {
    const fields = table.rows.map((row) => code(row[0]))
    expect(fields).toEqual([...Object.keys(SAMPLES), 'identifyAsElectron'])
    expect(manifestKeys()).toEqual(expect.arrayContaining(Object.keys(SAMPLES)))
    expect(manifestKeys()).not.toContain('identifyAsElectron')
  })

  for (const [index, row] of table.rows.entries()) {
    const key = code(row[0])
    holds(`${rowAt(table, index)} ${key} is set in orivon.json and reaches ${key === 'identifyAsElectron' ? 'the SDK settings, never the manifest' : 'the manifest'}`, () => {
      const value = key === 'identifyAsElectron' ? false : SAMPLES[key]
      const made = composed({ 'orivon.json': JSON.stringify({ [key]: value }), 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n' })
      if (key === 'identifyAsElectron') {
        expect(made.project.settings.identifyAsElectron).toBe(false)
        expect(made.manifest).not.toHaveProperty(key)
      } else {
        expect((made.manifest as unknown as Record<string, unknown>)[key]).toEqual(value)
      }
      expect(made.problems.filter((finding) => finding.level === 'problem')).toEqual([])
    })
  }

  holds(`${at(table)} what is left out comes from package.json`, () => {
    const made = composed({ 'package.json': '{ "name": "acme-shop", "version": "1.2.3" }\n' })
    expect(made.manifest).toMatchObject({ name: 'acme-shop', version: '1.2.3' })
  })
})

describe('what start and build tell you', () => {
  const table = tableOf('Level')

  holds(`${at(table)} the four levels are names of the support table's statuses`, async () => {
    const data = await supportData()
    const labels = data.statuses.map((status) => status.label)
    expect(table.rows.map((row) => row[0])).toEqual(['Unsupported', 'Partial', 'Different', 'Security'])
    expect(labels).toEqual(expect.arrayContaining(table.rows.map((row) => row[0] as string)))
  })

  reportMemberRows(at(blockOf('text', 'What start and build tell you', 'Node and Electron support')), blockOf('text', 'What start and build tell you', 'Node and Electron support').body, new Set())

  holds(`${at(table)} the packages you import are checked too: a call inside node_modules is named with the file and line of the package`, async () => {
    const files = {
      ...plainSite("import 'pkg'\n", 'src/main.ts'),
      'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { pkg: '1.0.0' } }),
      'node_modules/pkg/package.json': JSON.stringify({ name: 'pkg', version: '1.0.0', main: 'index.js' }),
      'node_modules/pkg/index.js': "const { globalShortcut } = require('electron')\nglobalShortcut.register('X', () => undefined)\n"
    }
    const { text } = await startOutput(files)
    expect(blockAfter(text, 'Node and Electron support')).toMatch(/✕ unsupported +electron\.globalShortcut +node_modules\/pkg\/index\.js:2\b/)
  })

  holds(`${at(table)} the report never stops a build: build ends with exit 0 over code that calls an unsupported function, and prints the report`, async () => {
    const dir = writeFolder(plainSite("import { globalShortcut } from 'electron'\nglobalShortcut.register('CommandOrControl+X', () => undefined)\n"))
    const built = await runCli(dir, ['build'])
    expect(built.code).toBe(0)
    expect(built.text).toContain('Node and Electron support')
    expect(built.text).toContain('✕ unsupported')
  })
})

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})

describe('the examples', () => {
  const FS = "from 'node:fs/promises'"
  const LISTEN = '.listen(8080'
  const EXPECTED: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
    FirstApp: [['net.tcp.listen.local 8080', LISTEN]],
    NodeModules: [['fs', FS], ['net.tcp.listen.local 8080', LISTEN]],
    ElectronModules: []
  }
  const variants = page.fences.filter((fence) => fence.variant !== null)

  holds(`${at(variants[0] ?? tableOf('Field'))} are three examples of six variants each: React, Next, and Vue and Svelte in TypeScript and JavaScript`, () => {
    for (const example of Object.keys(EXPECTED)) {
      expect(variants.filter((fence) => fence.variant?.example === example).map((fence) => `${fence.variant?.framework}/${fence.variant?.lang ?? 'ts'}:${fence.variant?.file}`)).toEqual(['react/ts:src/App.tsx', 'next/ts:app/page.tsx', 'vue/ts:src/App.vue', 'vue/js:src/App.vue', 'svelte/ts:src/App.svelte', 'svelte/js:src/App.svelte'])
    }
  })

  /** The framework templates `init` can write today, as `<framework>/<language>`. */
  const TEMPLATES_BUILT = new Set(['react/ts', 'vue/ts', 'vue/js', 'svelte/ts', 'svelte/js', 'next/ts', 'next/js'])
  /** The frameworks whose files detection reads where the framework starts: a detection row holds once its template is written too. */
  const DETECTION_READS = new Set(['react', 'vue', 'svelte', 'next'])
  for (const fence of variants) {
    const variant = fence.variant
    if (variant === null) continue
    const name = `${variant.example} ${variant.framework}/${variant.lang ?? 'ts'}`
    const wanted = (EXPECTED[variant.example] ?? []).map(([permission, needle]) => `${permission} ${variant.file}:${String(fence.body.split('\n').findIndex((line) => line.includes(needle)) + 1)}`)
    // The templates that exist: the rows of the others stay expected to fail until their template is written.
    const mark = TEMPLATES_BUILT.has(`${variant.framework}/${variant.lang ?? 'ts'}`) ? holds : fails
    const detectionMark = mark === holds && DETECTION_READS.has(variant.framework) ? holds : fails
    detectionMark(`${at(fence)} ${name} written to ${variant.file} of its template: detection finds ${wanted.length === 0 ? 'no permission' : 'each permission at its line'}`, async () => {
      const found = await detect(projectOf(templateWith(variant.framework, variant.lang, variant.file, fence.body)))
      expect(found.uses.filter((use) => use.file === variant.file).length, `detection reads ${variant.file}, which imports a Node or Electron module`).toBeGreaterThan(0)
      expect(found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)).toEqual(wanted)
    })
    mark(`${at(fence)} ${name} written to ${variant.file} of its template: it compiles`, async () => {
      const dir = templateWith(variant.framework, variant.lang, variant.file, fence.body)
      expect(await compilerIssues(dir, variant.file, fence.body)).toEqual([])
    })
  }

  holds(`${at(blockOf('text', 'Permissions', 'Permissions'))} the React example's permissions are the lines the page prints: fs at src/App.tsx:3 and net.tcp.listen.local 8080 at src/App.tsx:14`, async () => {
    const react = variants.find((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework === 'react')
    const found = await detect(projectOf(templateWith('react', null, 'src/App.tsx', react?.body ?? '')))
    expect(found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)).toEqual(['fs src/App.tsx:3', 'net.tcp.listen.local 8080 src/App.tsx:14'])
  })
})
