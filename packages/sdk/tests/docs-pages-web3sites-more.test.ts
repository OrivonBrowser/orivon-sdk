// More rows of docs/build/web3sites.mdx, which its own test file has no room for (a test file stays under 800 lines): what a wildcard
// never reaches, the questions `init` asks, the type of the `electron` import in a project set up by hand, and that detection reads
// the code and never runs it, the modules a component cannot import, the paths the person picked, the addresses the `fetch` permission
// reads, the folder `note.txt` is written to, the projects `init --desktop` takes, and the ready line `start` prints for every framework.
// Each row finds its sentence by its text, as the others do.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { detect } from '../src/detect/index.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { contractProse, lineOf, shimSupport, supportData, withShim } from './docs-pages-checks.ts'
import { insideLeftOut } from './docs-pages-hosts.ts'
import { ANGULAR_PROJECT, electronSite, reactProject } from './docs-pages-fixtures.ts'
import { initAnswered } from './docs-pages-init.ts'
import { shimFile, shimRowsOf, withShimSource } from './docs-pages-shim.ts'
import { SYNCED_DOCS, at, atPort, bootConfigOf, detected, fails, freePort, holds, initIn, manifestOf, pageOf, plainSite, projectOf, runCli, templateDir, treeOf, whilePreviewing, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'
import * as words from '../src/words.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('web3sites')
/** `web3sites.mdx:<line>` of the line that matches `needle`. */
const where = (needle: RegExp): string => lineOf('web3sites', needle)

describe('what a wildcard never reaches', () => {
  const limits = where(/^- \*\*A wildcard has limits/)
  const INSIDE = ['localhost:3000', '192.168.1.5:8080', '127.0.0.1:9000']
  const CODE = "import net from 'node:net'\nnet.connect(3000, 'localhost')\nnet.connect(8080, '192.168.1.5')\nnet.connect(9000, '127.0.0.1')\n"
  const held = async (pattern: string): Promise<string[]> => {
    const made = await manifestOf({ ...plainSite(CODE), 'orivon.json': JSON.stringify({ framework: 'html', capabilities: { net: { tcp: { connect: [pattern] } } } }) })
    return ((made.manifest.capabilities as { net: { tcp: { connect: string[] } } }).net.tcp.connect).slice().sort()
  }

  holds(`${limits} a wildcard never reaches a private or loopback address: a server the code connects to on this computer or a private address stays in the manifest beside *:*, a range and a sub-domain wildcard, and a pattern that names the host reaches it`, async () => {
    for (const pattern of ['*:*', '*:3000-9000', '*.example.com:*']) expect(await held(pattern), pattern).toEqual([...INSIDE, pattern].sort())
    expect(await held('localhost:3000'), 'a pattern that names the host and the port').toEqual([...INSIDE].sort())
    expect(await held('192.168.1.5:8080'), 'a private address named').toEqual([...INSIDE].sort())
  })

  // `check` asks the reader of a pattern (`rules/reach-net.ts`, `declares`) whether a declared host covers the server a page loads from, and a `*` covers a
  // name or a public address (`rules/host-pattern.ts`, `wildcardReaches`, the rule the row above holds through `compose.ts`), so an image from this computer or a
  // private address that a `*:443` alone declares is a warning, as Orivon refuses it, and one a pattern names is none.
  holds(`${limits} check warns of a page that shows an image from this computer, a private address or a loopback address when only a wildcard declares it, as Orivon refuses those`, () => {
    expect(insideLeftOut('*:443')).toEqual(['localhost:443', '192.168.1.5:443', '127.0.0.1:443'])
    expect(insideLeftOut('localhost:443', '192.168.1.5:443', '127.0.0.1:443')).toEqual([])
  })
})

describe('the questions init asks', () => {
  const asks = where(/^`init` asks for the framework and the language/)
  const questions = [words.initPrompt(words.initAskFramework, 'react'), words.initPrompt(words.initAskLang, 'ts')]

  holds(`${asks} init asks for the framework and then the language, and Enter on each takes React and TypeScript`, async () => {
    const made = await initAnswered(['', ''])
    expect(made.asked).toEqual(questions)
    expect(made.code).toBe(0)
    expect(made.files).toContain('src/App.tsx')
  })

  holds(`${asks} init takes the framework and the language the person types: vue and js write the Vue project in JavaScript`, async () => {
    const made = await initAnswered(['vue', 'js'])
    expect(made.asked).toEqual(questions)
    expect(made.files).toContain('src/App.vue')
    expect(made.files).not.toContain('src/App.tsx')
  })

  holds(`${where(/^With no terminal to ask at, pass `--framework` and `--lang`/)} with no terminal to ask at, init says to pass --framework and --lang, or --yes for those two, and writes nothing; each flag answers its own question`, async () => {
    const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }) })
    const run = await runCli(dir, ['init'])
    expect(run.code, run.text).toBe(2)
    expect(run.text).toContain(words.initScaffoldNeedsChoice)
    expect(Object.keys(treeOf(dir))).toEqual(['package.json'])
    const half = await runCli(writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }) }), ['init', '--framework', 'vue'])
    expect(half.code, half.text).toBe(2)
    expect(half.text).toContain(words.initScaffoldNeedsChoice)
  })
})

describe('the types of the electron import', () => {
  const sentence = where(/^In TypeScript the import type-checks with no `electron` installed/)
  const IMPORT = "import { app, clipboard, dialog, shell, safeStorage } from 'electron'\nexport const names = [app.getName(), clipboard.readText(), typeof dialog.showOpenDialog, typeof shell.openExternal, safeStorage.isEncryptionAvailable()]\n"

  /** What the compiler says of the import in a project whose tsconfig names `types`, with this repository's `orivon-sdk` as the project's own package and no `electron` installed. */
  const checked = (types: readonly string[]): string => {
    const dir = writeFolder({
      'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2023', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, skipLibCheck: true, lib: ['ES2023', 'DOM'], types }, include: ['src'] }),
      'src/main.ts': IMPORT
    })
    mkdirSync(join(dir, 'node_modules'), { recursive: true })
    symlinkSync(join(REPO_ROOT, 'packages/orivon-sdk'), join(dir, 'node_modules/orivon-sdk'), 'junction')
    expect(existsSync(join(dir, 'node_modules/electron'))).toBe(false)
    const run = spawnSync(process.execPath, [join(REPO_ROOT, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', dir], { encoding: 'utf8' })
    return run.status === 0 ? '' : `${run.stdout}${run.stderr}`.trim()
  }

  holds(`${sentence} the project init writes names orivon-sdk/types/electron, which types app, clipboard, dialog, shell and safeStorage: the TypeScript template of each framework names it, and the import type-checks with no electron installed`, () => {
    expect(readFileSync(join(templateDir('react', null), 'tsconfig.json'), 'utf8')).toContain('"orivon-sdk/types/electron"')
    expect(readFileSync(join(templateDir('vue', null), 'tsconfig.json'), 'utf8')).toContain('"orivon-sdk/types/electron"')
    expect(readFileSync(join(templateDir('svelte', null), 'tsconfig.json'), 'utf8')).toContain('"orivon-sdk/types/electron"')
    expect(readFileSync(join(templateDir('next', null), 'orivon-env.d.ts'), 'utf8')).toContain('types="orivon-sdk/types/electron"')
    const declared = readFileSync(join(REPO_ROOT, 'packages/orivon-sdk/types/electron.d.ts'), 'utf8')
    for (const name of ['app', 'clipboard', 'dialog', 'shell', 'safeStorage']) expect(declared, name).toMatch(new RegExp(`export const ${name}:`))
  })

  holds(`${sentence} a project set up by hand names it once, in the types of its tsconfig.json: the import type-checks then, and does not before`, () => {
    expect(checked(['orivon-sdk/types/electron'])).toBe('')
    expect(checked([])).toContain("Cannot find module 'electron'")
  })
})

describe('what detection does with the code', () => {
  holds(`${where(/^orivon-sdk reads your code, but it does not run it/)} orivon-sdk reads your code and does not run it: a page whose script writes a file and throws when it loads has its permissions found by detect, and build ships it, with neither happening`, async () => {
    const marker = join(writeFolder({}), 'ran.txt')
    const code = `import fs from 'node:fs'\nfs.writeFileSync(${JSON.stringify(marker)}, 'ran')\nthrow new Error('the page ran')\n`
    const files = plainSite(`${code}fetch('https://api.example.com/v1')\n`)
    const found = await detected(files)
    expect(found.rows.map((row) => `${row.permission} ${row.value ?? ''}`.trim())).toEqual(['fs', 'net.https.connect api.example.com:443'])
    const dir = writeFolder(files)
    const built = await runCli(dir, ['build'])
    expect(built.code, built.text).toBe(0)
    expect(existsSync(marker)).toBe(false)
  })
})

describe('what detection reads of a framework\'s project', () => {
  const FIXTURES = join(REPO_ROOT, 'packages/sdk/tests/fixtures/detect')

  holds(`${where(/^Each time you run `start` or `build`, orivon-sdk reads your code/)} orivon-sdk reads the code of a Nuxt, an Astro, an Angular, a React Router, a Gatsby, a Create React App and a Parcel project as it reads the others, so it holds for each framework the Frameworks page names: the first example, written as each framework writes a page, gives net.tcp.listen.local 8080 in the manifest and the Permissions block at its own file and line`, async () => {
    for (const name of ['nuxt-first', 'astro-first', 'angular-first', 'react-router-first', 'gatsby-first', 'cra-first', 'parcel-first']) {
      const { 'permissions.golden': golden, ...files } = treeOf(join(FIXTURES, name))
      expect((await manifestOf(files)).manifest.capabilities, name).toEqual({ net: { tcp: { listen: { local: ['8080'] } } } })
      expect(permissionsBlock((await detected(files)).rows), name).toEqual((golden ?? '').trimEnd().split('\n'))
    }
  })
})

describe('where a server listens', () => {
  const scopes = where(/^- \*\*A server on every interface asks for `network`, one on this device for `local`/)
  const BIND_SCOPE = 'src/shim/bind-scope.ts'
  type Scopes = { scopeForHost: (host: string | undefined) => string | undefined, openAtScope: (open: (scope: string) => Promise<string>, wanted: string) => Promise<string> }
  const denied = (): Error => Object.assign(new Error('denied'), { code: 'denied' })

  holds(`${scopes} a server on every interface, or on no host, asks for network and one on this device for local; where only local is granted, a server that asked for network listens on this device alone (the shim's own bind scope)`, withShimSource(BIND_SCOPE, async (shim) => {
    const { scopeForHost, openAtScope } = shim as unknown as Scopes
    for (const host of [undefined, '0.0.0.0', '::']) expect(scopeForHost(host), String(host)).toBe('network')
    for (const host of ['127.0.0.1', 'localhost', '::1']) expect(scopeForHost(host), host).toBe('local')
    const onlyLocal = async (scope: string): Promise<string> => {
      if (scope === 'network') throw denied()
      return scope
    }
    expect(await openAtScope(onlyLocal, 'network')).toBe('local')
    expect(await openAtScope(async (scope) => scope, 'network')).toBe('network')
    await expect(openAtScope(async () => { throw denied() }, 'local')).rejects.toMatchObject({ code: 'denied' })
  }))
})

describe('a Node module that is missing whole', () => {
  const imports = where(/can import a Node module directly: `fs`, `net`, `http`, `child_process`\. The few that/)

  holds(`${imports} the Node modules Supported functions lists as missing whole fail the build where a component imports one, naming it: the sentence links that list, the list is the shim's own, and a page that imports every one of them stops build with exit 1`, withShim('support.json', async () => {
    expect(page.links.some((link) => link.target === './supported-functions' && link.line === Number(imports.split(':')[1])), 'the sentence links the list').toBe(true)
    const listed = (await import(pathToFileURL(join(SYNCED_DOCS, 'src/components/NodeSupport/data.js')).href) as { MISSING_MODULES: string[] }).MISSING_MODULES
    expect(listed.length).toBeGreaterThan(0)
    expect(listed).toEqual(shimSupport().missing.node)
    const built = await runCli(writeFolder(plainSite(listed.map((name) => `import ${JSON.stringify(name)}\n`).join(''))), ['build'])
    expect(built.code, built.text).toBe(1)
    for (const name of listed) expect(built.text, name).toContain(words.adaptersUnmapped(name))
  }))
})

describe('a path the person picked', () => {
  const picked = where(/^`showOpenDialog` opens Orivon's file picker\..*Most of the synchronous ones throw `ENOSYS`, and `existsSync` answers\./)
  const PATHS = 'src/shim/fs/paths.ts'
  const SYNC = 'src/shim/fs/core-sync.ts'
  const NOTE = ['that the asynchronous `fs` calls read and write', 'The synchronous ones throw `ENOSYS`, apart from `existsSync`', '`readlinkSync` of the picked path']

  // The shim's `fs` imports its own files by `.js` names, which Node cannot load from the TypeScript, so this row reads the files that decide: the shim's
  // `src/shim/fs/tests/picked-support-note.test.ts` runs every synchronous call on a pick (each throws ENOSYS or names an `fs` member the shim lacks, but
  // `existsSync` and `readlinkSync`, which answer).
  holds(`${picked} the asynchronous fs calls read and write the stand-in path the picker answers, and most of the synchronous calls on it throw ENOSYS while existsSync answers: the shim's table and the table the page shows say so, every path-based synchronous call is refused before it reaches a wire, and existsSync and readlinkSync answer from the table of picks`, withShim('support.json', async (context) => {
    const [dialog] = shimRowsOf('electron.dialog', 'showOpenDialog')
    expect(dialog?.level).toBe('partial')
    const shown = (await supportData()).electronModules.find((module) => module.name === 'electron.dialog')?.rows.find((row) => row.names.includes('showOpenDialog'))
    for (const phrase of NOTE) {
      expect(dialog?.note, `the shim's note says ${phrase}`).toContain(phrase)
      expect(shown?.note, `the page's table says ${phrase}`).toContain(phrase)
    }
    if (!existsSync(shimFile(PATHS)) || !existsSync(shimFile(SYNC))) context.skip(`the shim at ${shimFile('')} has no ${PATHS} or ${SYNC}: set ORIVON_SHIM_ROOT to a checkout of the shim that has them`)
    const source = readFileSync(shimFile(PATHS), 'utf8')
    expect(source).toMatch(/export function pickedSyncError[\s\S]*?fsError\('ENOSYS',[\s\S]*?served by the asynchronous fs calls only/)
    expect(source).toMatch(/if \(resolvePickedPath\(text\) !== undefined\) throw pickedSyncError\(syscall, text\)/)
    expect(source).toMatch(/export function confineSync[\s\S]*?const confined = toConfinedPath\(path, syscall\)/)
    const sync = readFileSync(shimFile(SYNC), 'utf8')
    expect(sync).toMatch(/export function existsSyncCore[\s\S]*?const pickedAnswer = pickedExistsSync\(path\)\s+if \(pickedAnswer !== undefined\) return pickedAnswer/)
    expect(sync).toMatch(/export function doReadlinkSync[\s\S]*?const presence = pickedPresenceSync\(path\)\s+if \(presence === 'present'\) throw notALinkError\(text\)\s+if \(presence === 'absent'\) throw noSuchLinkError\(text\)/)
  }))
})

describe('the addresses the fetch permission reads', () => {
  const permission = where(/^\| `fetch` \| `\{\}` \| Any public address the browser can open/)
  const text = contractProse('fetch.ts')

  holds(`${permission} the fetch permission reads a public address: orivon.fetch never reaches this computer or the person's local network by any spelling or name, and refuses an address with a user name or password and, on a name the built-in engine decides, a port other than the scheme's own (the contract of orivon.fetch)`, () => {
    expect(text).toContain("What it never reaches: this computer and the person's local network, by any spelling or by any name that resolves there.")
    expect(text).toContain("credentials in the address; a written `localhost` or an address literal that is not public; on a name the built-in engine decides, a port other than the scheme's default")
    expect(text).toContain('a name that resolves to nothing or to an address inside')
  })
})

describe('a port 0', () => {
  const free = where(/^- \*\*A port 0 is a free port\./)
  const FREE = '49152-65535'
  /** A server and a socket, each on this device and on every interface, all on port 0. */
  const CODE = "import http from 'node:http'\nimport dgram from 'node:dgram'\nhttp.createServer(() => undefined).listen(0, '127.0.0.1')\nhttp.createServer(() => undefined).listen(0)\ndgram.createSocket('udp4').bind(0, '127.0.0.1')\ndgram.createSocket('udp4').bind(0)\n"
  const listens = (listing?: { local: string[], network: string[] }) => ({ tcp: { listen: listing }, udp: { bind: listing } })
  const made = (capabilities?: unknown) => manifestOf({ ...plainSite(CODE), 'orivon.json': JSON.stringify({ framework: 'html', ...(capabilities === undefined ? {} : { capabilities }) }) })

  holds(`${free} Orivon picks a port 0 inside the ranges you declare: with a range or a port written under local and under network, for a server and for a socket, the manifest holds those and no free range beside them`, async () => {
    const written = { net: listens({ local: ['9100-9110'], network: ['9200', '9300-9310'] }) }
    const found = await made(written)
    expect(found.manifest.capabilities).toEqual(written)
    expect(found.problems).toEqual([])
  })

  holds(`${free} where no port is declared, detection declares 49152-65535 for a port 0, which is what the person is asked to grant: under local and under network, for a server and for a socket, and beside a list that holds no port`, async () => {
    const all = { net: listens({ local: [FREE], network: [FREE] }) }
    expect((await made()).manifest.capabilities).toEqual(all)
    expect((await made({ net: listens({ local: [], network: [] }) })).manifest.capabilities).toEqual(all)
    expect((await made({ net: listens({ local: ['9100'], network: [] }) })).manifest.capabilities).toEqual({ net: listens({ local: ['9100'], network: [FREE] }) })
  })
})

describe('the folder build writes', () => {
  const folder = where(/^`build` compiles the site into `dist\/` \(`dist-orivon\/` where the framework's own build writes into `dist\/`, as Angular's does\)/)
  const SERVED = '<!doctype html>\n<title>ng</title>\n<script src="main.js"></script>\n'
  // `ng build` is not installed here: its command is replaced by one that writes what it writes, into the folder `init` read from angular.json.
  const NG_BUILD = `import { mkdirSync, writeFileSync } from 'node:fs'\nmkdirSync('dist/demo-app/browser', { recursive: true })\nwriteFileSync('dist/demo-app/browser/index.html', ${JSON.stringify(SERVED)})\nwriteFileSync('dist/demo-app/browser/main.js', 'document.title = "ng"\\n')\n`

  holds(`${folder} for an Angular project init sets out to dist-orivon, build writes the site there and leaves what ng build wrote in dist/ as it is, and preview serves dist-orivon/ and not dist/`, async () => {
    const dir = writeFolder({ ...ANGULAR_PROJECT, 'ng-build.mjs': NG_BUILD })
    const inited = await runCli(dir, ['init'])
    expect(inited.code, inited.text).toBe(0)
    const written = JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8')) as { build: { command: string, output: string }, out: string }
    expect(written.out).toBe('dist-orivon')
    writeFileSync(join(dir, 'orivon.json'), JSON.stringify({ ...written, build: { ...written.build, command: 'node ng-build.mjs' } }))
    const built = await runCli(dir, ['build'])
    expect(built.code, built.text).toBe(0)
    expect(Object.keys(treeOf(join(dir, 'dist-orivon')))).toEqual(expect.arrayContaining(['index.html', 'main.js', '.well-known/orivon.json', '.well-known/orivon-ddoc.json']))
    expect(Object.keys(treeOf(join(dir, 'dist'))).sort(), 'what ng build wrote stays where it is').toEqual(['demo-app/browser/index.html', 'demo-app/browser/main.js'])
    await whilePreviewing(dir, async (port, printed) => {
      expect(printed).toContain(`Serving dist-orivon at http://127.0.0.1:${String(port)}`)
    })
  })
})

describe('the ready line of every framework', () => {
  const READY = page.fences.find((fence) => fence.lang === 'text' && fence.heading === 'Your first Web3site' && fence.body.startsWith('Web3site ready'))
  if (READY === undefined) throw new Error('web3sites.mdx has no ready line block under Your first Web3site')

  holds(`${at(READY)} \`start\` prints that ready line, alone on its line, for a framework run by its own command (SvelteKit, Nuxt, Astro, Angular) as it does for the ones the SDK runs, and what Ctrl+C stops on the line after it`, async () => {
    const ready = READY.body
    for (const framework of ['sveltekit', 'nuxt', 'astro', 'angular']) {
      const dev = await freePort()
      const proxy = await freePort()
      const files = {
        'orivon.json': JSON.stringify({ framework, port: proxy, start: { command: `node dev.mjs ${String(dev)}`, url: `http://127.0.0.1:${String(dev)}` } }),
        'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n',
        'dev.mjs': "import { createServer } from 'node:http'\ncreateServer((request, response) => { response.setHeader('content-type', 'text/html'); response.end('<!doctype html><title>t</title>') }).listen(Number(process.argv[2]), '127.0.0.1')\n"
      }
      const run = await runCli(writeFolder(files), ['start'], /^Ctrl\+C/)
      const index = run.lines.findIndex((line) => line.startsWith('Web3site ready'))
      expect(run.lines.filter((line) => line.startsWith('Web3site ready')), `${framework}: ${run.text}`).toEqual([atPort(ready, proxy)])
      expect(run.lines[index + 1], framework).toBe(words.devStops(true))
      expect(run.lines.filter((line) => line.startsWith('Open ')), framework).toEqual([])
    }
  })
})

describe('init --desktop', () => {
  holds(`${where(/^`note.txt` is written to a folder on the person's computer that belongs to your site alone/)} the example saves note.txt by a relative path, and in the desktop app the main file makes the folder Electron keeps for the app the working folder once the app is ready, so it lands in a folder of the app's own, which the name init writes in package.json gives, since Electron names the folder after it`, async () => {
    const fences = page.fences.filter((fence) => fence.variant?.example === 'NodeModules')
    expect(fences.length).toBeGreaterThan(0)
    for (const fence of fences) expect(fence.body, at(fence)).toContain("writeFile('note.txt'")
    const dir = await initIn(['--desktop', '--yes'])
    const main = treeOf(dir)['main.cjs'] ?? ''
    expect(main).toContain("process.chdir(app.getPath('userData'))")
    expect(main, 'the shell makes no file-system call of its own').not.toContain("require('node:fs')")
    expect(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), 'without a name Electron names the folder Electron, which every app without one shares').toMatchObject({ name: expect.stringMatching(/^[a-z0-9][a-z0-9-]*$/) })
  })

  holds(`${where(/^- \*\*The main file runs in the page/)} the main file is the file orivon.json names, main.cjs in a project init --desktop wrote, and a build puts it in the site, where the boot runs it before the page's own script`, withShim('electron/boot', async () => {
    const written = JSON.parse(readFileSync(join(await initIn(['--desktop', '--yes']), 'orivon.json'), 'utf8')) as { electron: { main: string } }
    expect(written.electron.main).toBe('main.cjs')
    const { 'main.js': own, ...rest } = electronSite({ 'package.json': JSON.stringify({ name: 'toy-app', version: '1.0.0', main: 'main.cjs' }) }, { main: written.electron.main })
    const dir = writeFolder({ ...rest, 'main.cjs': own ?? '' })
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const out = Object.fromEntries(Object.entries(treeOf(dir)).filter(([path]) => path.startsWith('dist-orivon/')).map(([path, text]) => [path.slice('dist-orivon/'.length), text]))
    const config = bootConfigOf(out)
    expect(Object.keys(out), 'the main file is part of the site').toContain((config['main'] as { url: string }).url)
    const index = out[(config['pages'] as { path: string }[])[0]?.path ?? ''] ?? ''
    expect(index.indexOf('orivon-electron/boot.'), 'the boot is loaded first').toBeGreaterThanOrEqual(0)
    expect(index.indexOf('orivon-electron/boot.')).toBeLessThan(index.indexOf('orivon/held'))
  }))

  holds(`${where(/^\*\*Note:\*\* If you are planning to make your React, Vue or Svelte Web3site also available as a Desktop App/)} the note is for a React, Vue or Svelte Web3site: init --desktop writes the shell for each of the three, and refuses a Next.js one by name and writes nothing`, async () => {
    for (const framework of ['react', 'vue', 'svelte']) {
      const tree = treeOf(await initIn(['--desktop', '--yes', '--framework', framework]))
      expect(Object.keys(tree), framework).toEqual(expect.arrayContaining(['main.cjs', 'vite.desktop.config.ts']))
    }
    const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }), 'package-lock.json': '{}\n' })
    const run = await runCli(dir, ['init', '--desktop', '--framework', 'next', '--yes'])
    expect(run.code, run.text).toBe(2)
    expect(run.text).toContain('Next.js')
    expect(Object.keys(treeOf(dir))).not.toContain('main.cjs')
  })
})

describe('the examples in a project init --desktop has written', () => {
  const sentence = where(/^This example declares no permission/)
  const NODE = "from 'node:fs/promises'"
  const LISTEN = '.listen(8080'
  /** What each example declares, as the Permissions block names it: the server of the first, `fs` of the second at its own import, nothing for the third. */
  const DECLARES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
    FirstApp: [['net.tcp.listen.local 8080', LISTEN]],
    NodeModules: [['fs', NODE], ['net.tcp.listen.local 8080', LISTEN]],
    ElectronModules: []
  }
  const rowsOf = (found: { rows: readonly { permission: string, value: string | null, file: string, line: number }[] }): string[] =>
    found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)

  holds(`${sentence} the three examples declare, in a project init --desktop has written, what they declare in one it has not: the first its server, the second fs at its own line and its server, the third no permission`, async () => {
    const examples = page.fences.filter((fence) => fence.variant?.framework === 'react')
    expect(examples.map((fence) => fence.variant?.example)).toEqual(Object.keys(DECLARES))
    const plain = await initIn(['--yes'])
    const desktop = await initIn(['--desktop', '--yes'])
    expect(JSON.parse(readFileSync(join(desktop, 'orivon.json'), 'utf8'))).toMatchObject({ electron: { main: 'main.cjs' } })
    expect(existsSync(join(plain, 'main.cjs'))).toBe(false)
    for (const fence of examples) {
      const example = fence.variant?.example ?? ''
      const wanted = (DECLARES[example] ?? []).map(([permission, needle]) => `${permission} src/App.tsx:${String(fence.body.split('\n').findIndex((line) => line.includes(needle)) + 1)}`)
      const found: Record<string, { rows: string[], capabilities: unknown, problems: unknown[] }> = {}
      for (const [name, dir] of [['plain', plain], ['desktop', desktop]] as const) {
        writeFileSync(join(dir, 'src/App.tsx'), fence.body)
        const project = projectOf(dir)
        const detection = await detect(project)
        const composedManifest = composeManifest(project, detection)
        found[name] = { rows: rowsOf(detection), capabilities: composedManifest.manifest.capabilities, problems: composedManifest.problems }
      }
      expect(found['desktop']?.rows, `${example} after init --desktop`).toEqual(wanted)
      expect(found['desktop'], example).toEqual(found['plain'])
      expect(found['desktop']?.problems, example).toEqual([])
      if (example === 'ElectronModules') expect(found['desktop']?.capabilities, 'the pick is the permission').toEqual({})
    }
  })
})

describe('a script a component forks', () => {
  const reads = where(/^It reads a script a component starts with `child_process.fork` as well/)
  const root = where(/^A path counts from the site's root/)
  const FORK = "import { fork } from 'node:child_process'\n"
  const CHILD = "import { writeFileSync } from 'node:fs'\nwriteFileSync('out.txt', 'x')\n"
  const rowsOf = (found: Awaited<ReturnType<typeof detected>>): string[] => found.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)} ${row.reads}`)

  holds(`${reads} a script written as fork('/child.js') or as fork(new URL('./child.js', import.meta.url)) is read: what it uses is a row at its own line, and the row says which line forks it`, async () => {
    for (const call of ["'/child.js'", "new URL('./child.js', import.meta.url)"]) {
      const found = await detected(plainSite(`${FORK}fork(${call})\n`, 'main.js', { 'child.js': CHILD }))
      expect(rowsOf(found), call).toEqual([`fs child.js:1 ${words.readsForked(words.READS_FS, 'main.js', 2)}`])
      expect(found.capabilities, call).toEqual({ fs: {} })
    }
  })

  holds(`${root} a path counts from the site's root: the public folder of a project built by a framework, which the build copies into the site, and the folder of a site of plain pages`, withShim('aliases', async () => {
    const plain = await detected(plainSite(`${FORK}fork('/child.js')\n`, 'main.js', { 'child.js': CHILD }))
    expect(rowsOf(plain)).toEqual([`fs child.js:1 ${words.readsForked(words.READS_FS, 'main.js', 2)}`])
    const app = `${FORK}export default function App () {\n  fork('/child.js')\n  return null\n}\n`
    const files = { ...reactProject(app), 'public/child.js': CHILD }
    expect(rowsOf(await detected(files))).toEqual([`fs public/child.js:1 ${words.readsForked(words.READS_FS, 'src/App.tsx', 3)}`])
    const dir = writeFolderWithVite(files)
    const built = await runCli(dir, ['build'], undefined, 100_000)
    expect(built.code, built.text).toBe(0)
    expect(existsSync(join(dir, 'dist/child.js'))).toBe(true)
    const manifest = JSON.parse(readFileSync(join(dir, 'dist/.well-known/orivon.json'), 'utf8')) as { assets: string[] }
    expect(manifest.assets).toContain('child.js')
    const outside = await detected({ ...reactProject(app), 'child.js': CHILD })
    expect(rowsOf(outside), 'a file the build does not copy is not the site\'s').toEqual([])
    expect(outside.warnings.map((warning) => warning.text)).toEqual([words.warnForkScript('public/child.js')])
  }))

  const bundles = where(/^It bundles that script for Orivon too/)
  const PACKAGE = { 'node_modules/tiny-greeting/package.json': '{ "name": "tiny-greeting", "version": "1.0.0", "main": "index.js" }\n', 'node_modules/tiny-greeting/index.js': "exports.greeting = (name) => 'the package says hi to ' + name\n" }
  const IMPORTS = "import { writeFileSync } from 'node:fs'\nimport { greeting } from 'tiny-greeting'\nwriteFileSync('out.txt', greeting('child'))\n"
  const imported = (text: string): string[] => [...text.matchAll(/(?:^|[;{}\n])\s*(?:import|export)\s*(?:[^'"\n;]*?\sfrom\s*)?["']([^"']+)["']/g)].map((one) => one[1] as string)

  holds(`${bundles} a script that imports a Node module and a package is bundled with both, at the address the fork writes: its path in the public folder, or the asset a URL beside the component names`, withShim('aliases', async () => {
    for (const [call, file] of [["'/child.js'", 'public/child.js'], ["new URL('./child.js', import.meta.url)", 'src/child.js']] as const) {
      const app = `${FORK}export default function App () {\n  fork(${call})\n  return null\n}\n`
      const dir = writeFolderWithVite({ ...reactProject(app), ...PACKAGE, [file]: IMPORTS })
      const built = await runCli(dir, ['build'], undefined, 150_000)
      expect(built.code, built.text).toBe(0)
      const manifest = JSON.parse(readFileSync(join(dir, 'dist/.well-known/orivon.json'), 'utf8')) as { assets: string[] }
      const shipped = manifest.assets.filter((asset) => /(^|\/)child[^/]*\.js$/.test(asset))
      expect(shipped, call).toHaveLength(1)
      const text = readFileSync(join(dir, 'dist', shipped[0] as string), 'utf8')
      expect(imported(text), `${call}: nothing is left to import`).toEqual([])
      expect(text, `${call}: the package is in the bundle`).toContain('the package says hi to')
      if (!call.startsWith('new URL')) expect(shipped, 'a path is written where the fork writes it').toEqual(['child.js'])
    }
  }), 300_000)
})
