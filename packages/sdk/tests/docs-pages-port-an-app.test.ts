// docs/build/port-an-app.mdx held to the SDK: the command lines, what `init` prints and writes for an Electron app, the keys of the
// `electron` block, what `start` and `build` print and write for one, and `isOrivon`.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, vi } from 'vitest'
import { brokenLinks, compilerIssues, lineOf, orivonSdkExports, reportMemberRows, schemaIssues, shimSupport, sourceOf, tableFromData, withShim } from './docs-pages-checks.ts'
import { electronSite, freetubeConfig, freetubeProject, freetubeRenderer } from './docs-pages-fixtures.ts'
import { expectDefaultThenFull, REPORT_ROW_MS } from './docs-pages-report.ts'
import { IPC_BUS, expectIpcCopy, shimFile, shimRowsOf, shimSays, withShimSource } from './docs-pages-shim.ts'
import { at, atPort, blockAfter, bootConfigOf, commandTable, composed, detected, fails, holds, manifestOf, pageOf, projectOf, rowAt, runCli, startOutput, treeOf, whileServing, writeFolder } from './docs-pages-support.ts'
import { INVITE_LINE, withoutInvite } from './init-invite-support.ts'
import { FIXTURES } from './support.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { detect } from '../src/detect/index.ts'
import { loadProject } from '../src/project.ts'
import * as words from '../src/words.ts'
import { supportReport } from '../src/report/support.ts'

// A build here takes a minute where the computer is busy or slow: the limit only catches a hang.
vi.setConfig({ testTimeout: 300_000 })

const page = await pageOf('port-an-app')
/** `port-an-app.mdx:<line>` of the line that matches `needle`. */
const where = (needle: RegExp): string => lineOf('port-an-app', needle)
const fence = (lang: string, first: string) => {
  const found = page.fences.find((candidate) => candidate.lang === lang && candidate.body.startsWith(first))
  if (found === undefined) throw new Error(`port-an-app.mdx has no ${lang} block that starts ${first}`)
  return found
}
/** The first block of `lang` that has `text` in it: the page has more than one block of an `orivon.json`, and a row names the one it holds by what it says. */
const fenceWith = (lang: string, text: string) => {
  const found = page.fences.find((candidate) => candidate.lang === lang && candidate.body.includes(text))
  if (found === undefined) throw new Error(`port-an-app.mdx has no ${lang} block with ${text} in it`)
  return found
}
const tableOf = (header: string) => {
  const found = page.tables.find((table) => table.header[0] === header)
  if (found === undefined) throw new Error(`port-an-app.mdx has no table headed ${header}`)
  return found
}
const code = (cell: string | undefined): string => (cell ?? '').replace(/^`|`$/g, '')
const problems = (findings: readonly { level: string }[]): unknown[] => findings.filter((finding) => finding.level === 'problem')
const TWO_PAGES = "const fs = require('node:fs')\nfs.mkdirSync('dist', { recursive: true })\nfor (const name of ['index', 'hidden']) fs.writeFileSync(`dist/${name}.html`, '<!doctype html><html><body><script src=\"./page.js\"></script></body></html>')\nfs.writeFileSync('dist/page.js', '')\n"

describe('the command lines', () => {
  const lines = [
    ...page.fences.filter((candidate) => candidate.lang === 'bash').flatMap((candidate) => candidate.body.split('\n').map((line, index) => ({ line, place: `${at(candidate)}+${String(index)}` }))),
    ...page.inlineCode.map((span) => ({ line: span.text, place: at(span) }))
  ].filter(({ line }) => line.startsWith('npx orivon-sdk'))

  holds('are the three the page has: init, start and build', () => {
    expect(lines.map(({ line }) => line)).toEqual(['npx orivon-sdk init', 'npx orivon-sdk start', 'npx orivon-sdk build'])
  })

  for (const { line, place } of lines) {
    holds(`${place} \`${line}\` is a command line the command table takes`, async () => {
      expect(await (await commandTable())(line.replace(/^npx orivon-sdk\s+/, '').split(/\s+/))).toEqual({ ok: true, message: '' })
    })
  }
})

describe('init in an Electron app', () => {
  const found = fence('text', 'Electron app found')
  const written = fence('json', '{\n  "electron"')

  // init then says what it wrote for the visitor page, in a line of its own that the page's block ends before (init-visitor-paths.test.ts holds it).
  holds(`${at(found)} prints what it found, byte for byte`, async () => {
    const run = await runCli(writeFolder(freetubeConfig()), ['init'])
    const shown = run.lines.filter((line) => line !== INVITE_LINE).join('\n')
    expect(shown.slice(shown.indexOf('Electron app found')).trimEnd()).toBe(found.body)
    expect(run.lines.at(-1)).toBe(INVITE_LINE)
  })

  holds(`${at(written)} writes orivon.json with the block's electron keys, and changes nothing else`, async () => {
    const dir = writeFolder(freetubeConfig())
    const before = treeOf(dir)
    await runCli(dir, ['init'])
    const { 'orivon.json': file, ...rest } = treeOf(dir)
    expect(withoutInvite(JSON.parse(file ?? 'null') as Record<string, unknown>)).toEqual(JSON.parse(written.body))
    // What init writes for the visitor page is in .orivon/, the SDK's own folder: no file of the app.
    expect(Object.fromEntries(Object.entries(rest).filter(([path]) => !path.startsWith('.orivon/')))).toEqual(before)
  })

  holds(`${at(written)} the block loads, and composes a manifest the manifest schema accepts`, () => {
    const dir = writeFolder({ ...freetubeConfig(), 'orivon.json': written.body, 'dist/index.html': '<!doctype html>\n' })
    expect(problems(loadProject(dir).findings)).toEqual([])
    const manifest = composeManifest(projectOf(dir), { uses: [], rows: [], capabilities: {}, warnings: [] })
    expect(problems(manifest.problems)).toEqual([])
    expect(schemaIssues(manifest.manifest as unknown as Record<string, unknown>)).toEqual([])
  })
})

describe('the keys of the electron block', () => {
  const FILES: Readonly<Record<string, string>> = { 'static/main.html': '<!doctype html>\n', 'static/webtorrent.html': '<!doctype html>\n', 'packages/desktop-electron/server.ts': '\n', 'packages/loot-core/migrations/001.sql': '\n', 'serve.js': '\n' }
  const keys = tableOf('Key')
  const more = tableOf('The app')
  const VALUES: Readonly<Record<string, unknown>> = { start: 'node serve.js' }
  const wanted: { place: string, key: string, value: unknown }[] = [
    ...keys.rows.map((row, index) => ({ place: rowAt(keys, index), key: code(row[0]), value: VALUES[code(row[0])] })),
    ...more.rows.map((row, index) => {
      const entry = JSON.parse(`{${code(row[1])}}`) as Record<string, unknown>
      return { place: rowAt(more, index), key: Object.keys(entry)[0] as string, value: Object.values(entry)[0] }
    })
  ]

  for (const { place, key, value } of wanted) {
    holds(`${place} \`electron.${key}\` ${value === undefined ? 'as `init` writes it' : `set to ${JSON.stringify(value)}`} loads, and the project holds it as written`, () => {
      const dir = writeFolder(electronSite(FILES, value === undefined ? {} : { [key]: value }))
      const loaded = loadProject(dir)
      expect(problems(loaded.findings)).toEqual([])
      expect(loaded.project?.settings.electron).toHaveProperty([key])
      if (value !== undefined) expect(loaded.project?.settings.electron).toMatchObject({ [key]: value })
    })
  }

  holds(`${at(page.headings.find((heading) => heading.text === 'Add orivon-sdk') ?? keys)} paths start at the folder that holds orivon.json, which may be one package of a repository`, () => {
    const files = Object.fromEntries(Object.entries(electronSite()).map(([path, text]) => [`packages/desktop/${path}`, text]))
    const loaded = loadProject(join(writeFolder(files), 'packages/desktop'))
    expect(problems(loaded.findings)).toEqual([])
    expect(loaded.project?.settings.electron?.main).toBe('main.js')
  })

  holds(`${at(keys)} \`out\` is dist-orivon when there is an electron block, beside the desktop build in dist`, () => {
    expect(loadProject(writeFolder(electronSite())).project?.settings.out).toBe('dist-orivon')
  })
})

describe('start', () => {
  const ready = fence('text', 'Web3site ready')
  const report = fence('text', 'Node and Electron support')

  holds(`${at(ready)} prints the ready line alone on its line`, withShim('electron/boot', async () => {
    const { lines, port } = await startOutput(electronSite())
    expect(lines.filter((line) => line.startsWith('Web3site ready'))).toEqual([atPort(ready.body, port)])
  }))

  holds(`${at(report)} prints the support report of FreeTube's five calls, byte for byte, and then the ready line: none of them stops it`, async () => {
    const { text, port } = await startOutput(freetubeProject())
    expect(blockAfter(text, 'Node and Electron support').split('\n\n')[0]).toBe(report.body)
    expect(text).toContain(atPort(ready.body, port))
  })

  reportMemberRows(at(report), report.body, new Set())

  holds(`${where(/^The app's own code is listed in full/)} \`start\` and \`build\` print every line of the app's own code and of every function that does not work at all, one line for the rest of each package as the page shows it, and every line with \`--full\``, async () => {
    const example = page.inlineCode.find((span) => /^ws: /.test(span.text))
    if (example === undefined) throw new Error('port-an-app.mdx shows no line for a package')
    await expectDefaultThenFull(example.text)
  }, REPORT_ROW_MS)

  holds(`${where(/^An address that is no file of the site is answered with the first page/)} with a \`start\` command, the answer at an address that is no file is that server's, and the main process runs there as on the first page`, withShim('electron/boot', async () => {
    const page = '<!doctype html>\n<html><head><title>Toy</title><script src="app.js"></script></head><body></body></html>\n'
    const files = electronSite({ 'index.html': page, 'app.js': 'document.title = "app"\n', 'dev-server.js': readFileSync(`${FIXTURES}electron-dev/dev-server.js`, 'utf8') }, { start: 'node dev-server.js' })
    const [first, route] = await whileServing(files, async (port) => await Promise.all(['/', '/budget'].map(async (path) => await (await fetch(`http://127.0.0.1:${String(port)}${path}`)).text())))
    const boot = /src="\/?(orivon-electron\/boot\.[0-9a-f]{8}\.js)"/
    expect(route, 'the dev server answered it').toContain('toy dev server')
    expect(boot.exec(route ?? '')?.[1], 'the boot that starts the main process stands ahead of the page there').toBe(boot.exec(first ?? '')?.[1] ?? 'no boot on the first page')
    expect(route, 'the page\'s own script waits for it').toContain('<script type="orivon/held" data-orivon-type="classic" src="app.js"></script>')
  }))

  holds(`${where(/^`start` and `build` print the same two reports as for any Web3site/)} \`build\` prints the same two reports as \`start\` for FreeTube: the permissions, and the Node and Electron support whose lines the page shows`, withShim('electron/boot', async () => {
    const [started, built] = await Promise.all([startOutput(freetubeProject()), runCli(writeFolder(freetubeProject()), ['build'], undefined, 300_000)])
    expect(built.code, built.text).toBe(0)
    for (const header of ['Permissions', 'Node and Electron support']) {
      expect(blockAfter(started.text, header), `start prints ${header}`).not.toBe('')
      expect(blockAfter(built.text, header), header).toBe(blockAfter(started.text, header))
    }
    expect(blockAfter(built.text, 'Node and Electron support').split('\n\n')[0]).toBe(report.body)
  }))
})

describe('what build writes for an Electron app', () => {
  const heading = page.headings.find((candidate) => candidate.text === 'Build it')

  holds(`${where(/^`build` writes the Web3site into `dist-orivon\/`, beside the desktop build in `dist\/`/)} \`build\` writes the main process and the preload minified, and a source map beside each only where keepSourceMaps is true in orivon.json`, withShim('electron/boot', async () => {
    const built = async (files: Record<string, string>): Promise<Record<string, string>> => {
      const dir = writeFolder(files)
      const run = await runCli(dir, ['build'])
      expect(run.code, run.text).toBe(0)
      return treeOf(dir)
    }
    const parts = (tree: Record<string, string>): string[] => Object.keys(tree).filter((path) => /^dist-orivon\/orivon-electron\/(?:main|preload)\.[0-9a-f]{8}\.js$/.test(path))
    const site = electronSite()
    const left = await built(site)
    expect(parts(left)).toHaveLength(2)
    for (const path of parts(left)) {
      expect(left[path], path).not.toContain('// main.js')
      expect((left[path] ?? '').trimEnd().split('\n').length, `${path} is a few long lines`).toBeLessThan(10)
    }
    expect(Object.keys(left).filter((path) => path.endsWith('.map')), 'no source map unless the key is true').toEqual([])
    const kept = await built({ ...site, 'orivon.json': JSON.stringify({ ...JSON.parse(site['orivon.json'] ?? '{}') as object, keepSourceMaps: true }) })
    expect(Object.keys(kept).filter((path) => path.endsWith('.map')).sort()).toEqual(parts(kept).map((path) => `${path}.map`).sort())
  }))

  const place = heading === undefined ? at(page.fences[0] as { file: string, line: number }) : at(heading)

  holds(`${place} \`build\` writes the Web3site into dist-orivon, beside the desktop build in dist, and exits 0`, withShim('electron/boot', async () => {
    const dir = writeFolder(electronSite())
    const run = await runCli(dir, ['build'])
    const tree = treeOf(dir)
    expect(run.code).toBe(0)
    expect(Object.keys(tree)).toEqual(expect.arrayContaining(['dist/index.html', 'dist-orivon/index.html']))
  }))

  holds(`${where(/^`build` writes the Web3site into `dist-orivon\/`, beside the desktop build in `dist\/`/)} \`build\` leaves the desktop build in dist as the app's own build command wrote it`, withShim('electron/boot', async () => {
    const dir = writeFolder(electronSite())
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const alone = writeFolder(electronSite())
    expect(spawnSync(process.execPath, ['build.js'], { cwd: alone }).status).toBe(0)
    const desktop = (tree: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(tree).filter(([path]) => path.startsWith('dist/')))
    expect(desktop(treeOf(dir))).toEqual(desktop(treeOf(alone)))
  }))

  holds(`${place} the build holds the boot script, the shared runtime, the main process and the preload, and the page's scripts are held until they have run`, withShim('electron/boot', async () => {
    const dir = writeFolder(electronSite())
    await runCli(dir, ['build'])
    const out = Object.fromEntries(Object.entries(treeOf(dir)).filter(([path]) => path.startsWith('dist-orivon/')).map(([path, text]) => [path.slice('dist-orivon/'.length), text]))
    expect(Object.keys(out).filter((path) => path.startsWith('orivon-electron/')).map((path) => path.replace(/\.[0-9a-z]+\.js$/, '.js')).sort()).toEqual(['orivon-electron/boot.js', 'orivon-electron/main.js', 'orivon-electron/preload.js', 'orivon-electron/runtime.js'])
    const config = bootConfigOf(out)
    const index = (config['pages'] as { path: string }[])[0]?.path ?? ''
    expect(out[index]).toContain('type="orivon/held"')
    expect((out[index] ?? '').indexOf('orivon-electron/boot.')).toBeLessThan((out[index] ?? '').indexOf('orivon/held'))
  }))

  holds(`${place} an app without a preload leaves it out`, withShim('electron/boot', async () => {
    const files = electronSite()
    const { 'preload.js': _preload, ...rest } = files
    const dir = writeFolder({ ...rest, 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'dist/index.html', build: 'node build.js' } }) })
    await runCli(dir, ['build'])
    const out = Object.fromEntries(Object.entries(treeOf(dir)).filter(([path]) => path.startsWith('dist-orivon/')).map(([path, text]) => [path.slice('dist-orivon/'.length), text]))
    expect(bootConfigOf(out)['preload']).toBeNull()
  }))
})

describe('apps with more parts', () => {
  const more = tableOf('The app')
  const outOf = async (files: Record<string, string>): Promise<Record<string, string>> => {
    const dir = writeFolder(files)
    await runCli(dir, ['build'])
    return Object.fromEntries(Object.entries(treeOf(dir)).filter(([path]) => path.startsWith('dist-orivon/')).map(([path, text]) => [path.slice('dist-orivon/'.length), text]))
  }

  holds(`${rowAt(more, 0)} the first page is the tab, and the others run hidden beside it`, withShim('electron/boot', async () => {
    const out = await outOf(electronSite({ 'build.js': TWO_PAGES }, { page: ['dist/index.html', 'dist/hidden.html'] }))
    expect(bootConfigOf(out)['pages']).toEqual([{ path: 'index.html', hidden: false, require: false }, { path: 'hidden.html', hidden: true, require: false }])
    for (const path of ['index.html', 'hidden.html']) expect(out[path], `${path} waits for the main process`).toContain('type="orivon/held"')
  }))

  holds(`${rowAt(more, 1)} each file of processes is bundled, and the boot configuration names where it went`, withShim('electron/boot', async () => {
    const out = await outOf(electronSite({ 'server.js': "console.log('server')\n" }, { processes: ['server.js'] }))
    expect(Object.keys(out).some((path) => /^orivon-electron\/process-0\.[0-9a-z]+\.js$/.test(path))).toBe(true)
    const placed = (bootConfigOf(out)['processes'] as Record<string, { url: string, format: string }>)['server.js']
    expect(placed?.url).toMatch(/^orivon-electron\/process-0\./)
    expect(out[placed?.url ?? ''], 'the configuration names a file the build wrote').toBeDefined()
  }))

  const forks = where(/^For `processes`, `build` warns at each `utilityProcess\.fork`/)
  holds(`${forks} \`build\` warns at the line of a fork whose file the key does not list, with the key to add, and says nothing of one it lists`, withShim('electron/boot', async () => {
    const main = "const { app, BrowserWindow, utilityProcess } = require('electron')\nconst path = require('node:path')\napp.whenReady().then(() => { utilityProcess.fork(path.join(__dirname, 'server.js')); new BrowserWindow({}).loadFile('dist/index.html') })\n"
    const said = `warning main.js:3: ${words.electronUnlistedFork('server.js')}`
    const files = { 'main.js': main, 'server.js': "console.log('server')\n" }
    const unlisted = await runCli(writeFolder(electronSite(files)), ['build'])
    expect(unlisted.code, unlisted.text).toBe(0)
    expect(unlisted.lines.filter((line) => line === said)).toHaveLength(1)
    expect(said).toContain('electron.processes')
    const listed = await runCli(writeFolder(electronSite(files, { processes: ['server.js'] })), ['build'])
    expect(listed.code, listed.text).toBe(0)
    expect(listed.lines).not.toContain(said)
  }))

  holds(`${rowAt(more, 2)} the files of files are shipped with the Web3site, where the app looks for them`, withShim('electron/boot', async () => {
    const out = await outOf(electronSite({ 'migrations/001.sql': 'select 1;\n' }, { files: ['migrations'] }))
    const config = bootConfigOf(out)
    const files = config['files'] as { index: string, stamp: string } | null
    expect(files).not.toBeNull()
    const index = JSON.parse(out[files?.index ?? ''] ?? 'null') as { stamp: string, parts: { url: string }[], files: { path: string }[] }
    expect(index.stamp).toBe(files?.stamp)
    // The boot writes each file at its path under the app path; the app's main is at the folder of orivon.json, so
    // `path.join(__dirname, 'migrations')` is where the file lands.
    expect(index.files.map((file) => `${String(config['appPath'])}/${file.path}`)).toEqual([`${String(config['mainDirname'])}/migrations/001.sql`])
    expect(index.parts.map((part) => out[part.url]).join('')).toBe('select 1;\n')
  }))

  holds(`${rowAt(more, 1)} a process is bundled as main is: a name nothing declares, which the app's own build would write, is said at its line in both and reads undefined`, withShim('electron/boot', async () => {
    const files = electronSite({ 'main.js': `${electronSite()['main.js'] ?? ''}globalThis.stamp = BUILD_STAMP\n`, 'server.js': 'globalThis.stamp = BUILD_STAMP\n' }, { processes: ['server.js'] })
    const dir = writeFolder(files)
    const run = await runCli(dir, ['build'])
    for (const file of ['main.js:3', 'server.js:1']) expect(run.text).toContain(words.findingLine({ level: 'warning', file, what: words.electronFreeName('BUILD_STAMP') }))
    const out = treeOf(join(dir, 'dist-orivon'))
    const placed = (bootConfigOf(out)['processes'] as Record<string, { url: string }>)['server.js']
    expect(out[placed?.url ?? '']).toContain('globalThis.BUILD_STAMP')
  }))

  holds(`${where(/^A page of the folder that `page` does not list is a file of the site/)} such a page is not held, and its script carries the Node module it loads`, withShim('electron/boot', async () => {
    const build = [
      "const fs = require('node:fs')",
      "fs.mkdirSync('dist', { recursive: true })",
      "fs.writeFileSync('dist/index.html', '<!doctype html><html><body><script src=\"page.js\"></script></body></html>')",
      "fs.writeFileSync('dist/page.js', 'document.title = \"app\"')",
      "fs.writeFileSync('dist/about.html', '<!doctype html><html><body><script src=\"join.js\"></script></body></html>')",
      "fs.writeFileSync('dist/join.js', 'window.joined = require(\"node:path\").join(\"a\", \"b\")')",
      ''
    ].join('\n')
    const out = await outOf(electronSite({ 'build.js': build }))
    expect(out['about.html']).not.toContain('orivon/held')
    const script = /<script\b[^>]* src="(join\.[0-9a-f]{8}\.js)"/.exec(out['about.html'] ?? '')?.[1] ?? 'no bundle'
    const window: Record<string, unknown> = {}
    runInNewContext(out[script] ?? '', { window, TextEncoder, TextDecoder })
    expect(window['joined'], 'it runs with no boot and no runtime before it').toBe('a/b')
  }))
})

describe('permissions', () => {
  const block = fenceWith('json', '"*:443"')

  holds(`${at(page.headings.find((heading) => heading.text === 'Permissions') ?? block)} detection reads the main process and the preload as well as the page`, async () => {
    const use = (_file: string, host: string): string => `import net from 'node:net'\nnet.connect(6667, '${host}')\n`
    const found = await detect(projectOf(writeFolder(electronSite({ 'main.js': use('main', 'main.example.com'), 'preload.js': use('preload', 'preload.example.com') }))))
    expect(found.uses.filter((entry) => entry.module === 'net' && entry.member === 'connect').map((entry) => `${entry.role}:${entry.file}`).sort()).toEqual(['main:main.js', 'preload:preload.js'])
  })

  holds(`${at(block)} the capability the block declares is one the manifest schema accepts`, () => {
    expect(schemaIssues({ capabilities: { net: { https: { connect: ['*:443'] } } } })).toEqual([])
  })

  holds(`${at(block)} the block loads, and composes a manifest the manifest schema accepts`, () => {
    const made = composed({ ...electronSite(), 'orivon.json': block.body })
    expect(problems(made.problems)).toEqual([])
    expect(schemaIssues(made.manifest as unknown as Record<string, unknown>)).toEqual([])
  })
})

describe('permissions, the hosts a server answers with', () => {
  const block = fenceWith('json', '"*:443"')

  holds(`${where(/^The hosts a server answers with/)} the hosts a server answers with are added to orivon.json by hand, and a sub-domain wildcard is one the manifest holds as written, the manifest schema accepts and start and build take without a problem`, () => {
    const made = composed({ ...electronSite(), 'orivon.json': block.body.replace('*:443', '*.example.com:443') })
    expect(problems(made.problems)).toEqual([])
    expect(made.manifest.capabilities).toMatchObject({ net: { https: { connect: ['*.example.com:443'] } } })
    expect(schemaIssues(made.manifest as unknown as Record<string, unknown>)).toEqual([])
  })

  const hosts = where(/^FreeTube's thumbnails come from/)
  const freetube = fenceWith('json', 'i.ytimg.com')
  /** FreeTube's `orivon.json`: the `electron` keys `init` writes, and the capabilities of `extra`. */
  const freetubeFile = (extra: unknown): string => JSON.stringify({ ...JSON.parse(fence('json', '{\n  "electron"').body) as object, ...extra as object })

  holds(`${hosts} FreeTube's block lists the two hosts YouTube's answers name, and the manifest holds them with the three its code writes, which the sentence names: the block loads and the manifest schema accepts it`, async () => {
    const made = await manifestOf({ ...freetubeRenderer(), 'orivon.json': freetubeFile(JSON.parse(freetube.body)) })
    expect(problems(made.problems)).toEqual([])
    const connect = (made.manifest.capabilities as { net: { https: { connect: string[] } } }).net.https.connect
    expect(connect.slice(0, 2)).toEqual(['i.ytimg.com:443', 'yt3.ggpht.com:443'])
    const detected = connect.slice(2).sort()
    expect(detected).toEqual(['api.github.com:443', 'api.invidious.io:443', 'www.youtube.com:443'])
    expect(JSON.parse(freetube.body)).toEqual({ capabilities: { net: { https: { connect: ['i.ytimg.com:443', 'yt3.ggpht.com:443'] } } } })
    const sentence = sourceOf('port-an-app').split('\n').find((line) => line.startsWith("FreeTube's thumbnails come from")) ?? ''
    for (const host of [...connect.slice(0, 2), ...detected]) expect(sentence, host).toContain(`\`${host.replace(/:443$/, '')}\``)
    expect(schemaIssues(made.manifest as unknown as Record<string, unknown>)).toEqual([])
  })
})

describe('isOrivon', () => {
  const snippet = fence('js', "import { isOrivon }")

  holds(`${at(snippet)} the block is JavaScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/proxy.js', snippet.body)).toEqual([])
  })

  holds(`${at(snippet)} orivon-sdk exports isOrivon, which answers false in the desktop app`, async () => {
    expect((await orivonSdkExports())['isOrivon']).toBeTypeOf('function')
    expect(((await orivonSdkExports())['isOrivon'] as () => boolean)()).toBe(false)
  })

  holds(`${at(snippet)} isOrivon answers true where the page has \`orivon\``, async () => {
    const holder = globalThis as { orivon?: object }
    holder.orivon = { version: 0 }
    try {
      expect(((await orivonSdkExports())['isOrivon'] as () => boolean)()).toBe(true)
    } finally {
      delete holder.orivon
    }
  })

})

/** The capabilities that declare each key a refusal names, as `orivon.json` writes them. */
const KEYS: Readonly<Record<string, Record<string, unknown>>> = {
  'net.tcp.listen.local': { net: { tcp: { listen: { local: ['8080'] } } } },
  'net.udp.bind.network': { net: { udp: { bind: { network: ['6881'] } } } },
  'net.tcp.connect': { net: { tcp: { connect: ['irc.libera.chat:6667'] } } }
}

/** An Electron app of one file of main: `main` is its source, and `files` more of the project's files. */
const appOf = (main: string, files: Readonly<Record<string, string>> = {}): Record<string, string> => ({
  'package.json': JSON.stringify({ name: 'toy', version: '1.0.0', main: 'main.js', devDependencies: { electron: '43.4.0' } }),
  'main.js': main,
  ...files
})

describe('init in a repository of several packages, and where it finds nothing', () => {
  holds(`${where(/^In a repository of several packages, run `init` in the app's own package/)} at the root of the repository, init names the app's package and writes nothing`, async () => {
    const files = {
      'package.json': JSON.stringify({ name: 'repo', version: '1.0.0', private: true, workspaces: ['packages/*'] }),
      ...Object.fromEntries(Object.entries(appOf("const { BrowserWindow } = require('electron')\nnew BrowserWindow({}).loadFile('index.html')\n", { 'index.html': '<!doctype html>\n' })).map(([path, text]) => [`packages/desktop/${path}`, text]))
    }
    const dir = writeFolder(files)
    const run = await runCli(dir, ['init'])
    expect(run.lines).toContain(words.findingLine({ level: 'problem', file: 'package.json', what: words.initWorkspaceApp('packages/desktop') }))
    expect(treeOf(dir)).toEqual(files)
  })

  const none = where(/^Where `init` finds no `main` or `page`, its row reads `none found`/)
  holds(`${none} where main loads a page init cannot read, the page row reads none found and says what to write by hand, orivon.json is still written with the keys init found, and the exit code is 1`, async () => {
    const dir = writeFolder(appOf("const { BrowserWindow } = require('electron')\nnew BrowserWindow({}).loadURL(process.argv[2])\n"))
    const run = await runCli(dir, ['init'])
    expect(run.code, run.text).toBe(1)
    expect(run.lines.find((line) => /^ {2}page\b/.test(line))).toContain(words.electronNoneFound)
    expect(run.text).toContain(words.electronPageByHand)
    expect(withoutInvite(JSON.parse(treeOf(dir)['orivon.json'] ?? 'null') as Record<string, unknown>)).toEqual({ electron: { main: 'main.js' } })
  })

  holds(`${where(/^\| `main` \| The file the main process starts from/)} main may name a file the app's own build writes: build, and start, run that build before they look for it`, withShim('electron/boot', async () => {
    const built: Record<string, string> = { ...electronSite({}, { main: 'dist/main.js' }), 'build.js': `${electronSite()['build.js'] ?? ''}require('node:fs').writeFileSync('dist/main.js', ${JSON.stringify(electronSite()['main.js'])})\n` }
    const { 'main.js': _source, ...files } = built
    const run = await runCli(writeFolder(files), ['build'])
    expect(run.code, run.text).toBe(0)
    const started = await startOutput(files)
    expect(started.lines.filter((line) => line.startsWith('problem')), started.text).toEqual([])
    expect(started.lines.some((line) => line.startsWith('Web3site ready')), started.text).toBe(true)
  }))
})

describe('what a window loads, and what the shim says of a window without web security', () => {
  holds(`${where(/^5\. \*\*The first window is the tab/)} the first loadURL or loadFile answers the page already open, a later one moves the page to another path under the same scheme and host and rejects for any other address, and a later window is painted inside the tab with a page the build lists, or is a window of the system (the shim's support.json rows of webContents.loadURL and BrowserWindow)`, withShim('support.json', () => {
    const load = shimRowsOf('electron.webContents', 'loadURL')[0]?.note
    expect(load).toContain('A load shows a page the build lists')
    expect(load).toContain('a later load there moves it to another path, query or hash under the same scheme and host')
    expect(load).toContain('and rejects for any other address')
    for (const phrase of ['A later window is painted inside the tab', 'a window made during a click or a key press', 'at least 360 by 240, is a window of the system instead', 'The browser first asks the person']) expect(shimRowsOf('electron', 'BrowserWindow')[0]?.note, phrase).toContain(phrase)
  }))

  const web = where(/^6\. \*\*A window without web security reads other sites/)
  holds(`${web} FreeTube's window with webSecurity false reads other sites' answers: the requests go out through the Web3site's network permission, with the cookies main set and never the person's own, and pass the hooks main set on session.webRequest (the shim's support.json rows of BrowserWindow and session)`, withShim('support.json', () => {
    const window = shimRowsOf('electron', 'BrowserWindow')[0]?.note
    for (const phrase of ["With `webSecurity: false` the window's page reads other sites' answers", 'which needs the network permission of the host', "the cookies of the window's session, never the person's", 'through its `webRequest` hooks']) expect(window, phrase).toContain(phrase)
    expect(shimRowsOf('electron.session', 'webRequest.onBeforeRequest')[0]?.note).toContain("the pages' `fetch` and `XMLHttpRequest`")
    expect(shimRowsOf('electron.session', 'cookies.get')[0]?.note).toContain("never the person's browser cookies")
  }))

  holds(`${where(/^7\. \*\*Desktop setup is fitted to a tab/)} a menu bar, a tray icon, a single-instance lock and a scheme served with protocol.handle are fitted to a tab and the report lists them: the shim's support.json says a bar is drawn over the page, a listener is never called, one tab is the instance and the scheme has the site's origin, each at a level the report prints`, withShim('support.json', () => {
    expect(shimRowsOf('electron.Menu', 'setApplicationMenu')[0]?.note).toContain('has a bar over the top of the page')
    expect(shimRowsOf('electron.Tray', 'on')[0]?.note).toContain('never called')
    expect(shimRowsOf('electron.app', 'requestSingleInstanceLock')[0]?.report).toBe('one tab of the site is the instance')
    const handle = shimRowsOf('electron.protocol', 'handle')[0]
    expect([handle?.level, handle?.report]).toEqual(['different', "a page of the app's scheme has the site's origin"])
  }))
})

describe('the levels of the report, and what a port declares', () => {
  const levels = tableOf('Level')
  const unsupported = levels.rows.findIndex((row) => row[0] === 'Unsupported')
  const unknown = levels.rows.findIndex((row) => row[0] === 'Unknown')
  holds(`${rowAt(levels, unknown)} a call the table has no row for prints as unknown, with its name, and is counted among the lines to review`, async () => {
    const table = await tableFromData()
    const lines = supportReport([{ module: 'fs', member: 'noSuchFunction', args: [], file: 'main.js', line: 3, column: 1, own: true, package: null, role: 'main' }], table)
    expect(lines.some((line) => line.includes('? unknown') && line.includes('fs.noSuchFunction'))).toBe(true)
    expect(lines.at(-1)).toMatch(/\b1 to review$/)
  })

  holds(`${rowAt(levels, unsupported)} a Node module Orivon has none of, such as quic, fails the build where your own code imports it: build exits 1 naming it`, withShim('support.json', async () => {
    const run = await runCli(writeFolder({ ...electronSite({ 'main.js': "const quic = require('node:quic')\nconsole.log(quic.listen)\n" }) }), ['build'])
    expect(run.code, run.text).toBe(1)
    expect(run.text).toContain('quic')
  }))

  const stops = where(/^A call that fails when the app starts is the one to act on: if it throws, or rejects where the app awaits it/)
  const [BOOT, HOLD, OVERLAY] = ['src/shim-electron/boot.ts', 'src/shim-electron/page-hold.ts', 'src/shim-electron/error-overlay.ts']
  // The shim's own tests run a main process that throws, one that rejects, and one that rejects after its window loaded; this row reads the files that decide.
  holds(`${stops} a call that throws, or rejects where the app awaits it, before the first window opens, stops the app and the page shows the error; a call the app catches does not reach the page, and a rejection nobody awaits after the window loaded the page is not drawn (the shim's rows of showErrorBox and setProxy, and the boot's listeners, which end when the page is no longer held)`, withShim('support.json', (context) => {
    expect(shimRowsOf('electron.dialog', 'showErrorBox')[0]?.level).toBe('different')
    expect(shimRowsOf('electron.session', 'setProxy')[0]?.note).toContain('make `setProxy` reject and keep what the session had')
    for (const file of [BOOT, HOLD, OVERLAY]) if (!existsSync(shimFile(file))) context.skip(`the shim at ${shimFile('')} has no ${file}: set ORIVON_SHIM_ROOT to a checkout of the shim that has it`)
    const boot = readFileSync(shimFile(BOOT), 'utf8')
    expect(boot).toMatch(/const heard = \(event: Event\): void => \{\s*if \(!page\.held\) \{\s*for \(const type of types\) view\.removeEventListener\(type, heard\)\s*return\s*\}[\s\S]*?page\.showError\(event\.type === 'error' \? error \?\? message : reason\)/)
    expect(boot).toMatch(/for \(const type of types\) view\.addEventListener\(type, heard\)/)
    expect(boot).toMatch(/await loadBundle\(global, config\.main\)[\s\S]*?\} catch \(error\) \{\s*threw = true[\s\S]*?if \(!\(error instanceof ProcessExited\)\) page\.showError\(error\)/)
    expect(readFileSync(shimFile(HOLD), 'utf8')).toMatch(/showError: \(error\) => \{\s*console\.error\(error\)\s*if \(held\) drawError\(document, error\)\s*\}/)
    expect(readFileSync(shimFile(OVERLAY), 'utf8')).toContain("export const STOPPED = 'This app stopped before it opened a window.'")
  }))

  const refused = where(/^In Orivon, a listen, a bind or a connect your permissions do not cover/)
  holds(`${refused} a listen, a bind or a connect the permissions do not cover fails with Node's EACCES error, which names the key to add and the port or the host it asked for (the shim's refusal, given the browser's answer)`, withShimSource('src/shim/net/refused.ts', (refusal) => {
    const { refusedOpen, refusedConnect } = refusal as { refusedOpen: (error: unknown, syscall: 'listen' | 'bind', host: string | undefined, port: number) => Error & Record<string, unknown> | undefined, refusedConnect: (error: unknown, host: string, port: number, secure: boolean) => Error & Record<string, unknown> | undefined }
    const denied = { code: 'denied', message: 'no permission covers it' }
    const listen = refusedOpen(denied, 'listen', '127.0.0.1', 8080)
    const bind = refusedOpen(denied, 'bind', undefined, 6881)
    const connect = refusedConnect(denied, 'irc.libera.chat', 6667, false)
    expect([listen?.code, bind?.code, connect?.code]).toEqual(['EACCES', 'EACCES', 'EACCES'])
    expect(listen?.message).toMatch(/8080.*net\.tcp\.listen\.local/)
    expect(bind?.message).toMatch(/6881.*net\.udp\.bind\.network/)
    expect(connect?.message).toContain('irc.libera.chat:6667 in the hosts of net.tcp.connect')
    for (const [name, capabilities] of Object.entries(KEYS)) expect(schemaIssues({ capabilities }), name).toEqual([])
  }))

  const declares = where(/^A port that lists `files` declares `fs`/)
  const declared = async (dir: string): Promise<{ block: string, capabilities: Record<string, unknown> }> => {
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const manifest = JSON.parse(treeOf(dir)['dist-orivon/.well-known/orivon.json'] ?? 'null') as { capabilities: Record<string, unknown> }
    return { block: blockAfter(run.text, 'Permissions'), capabilities: manifest.capabilities }
  }

  holds(`${declares} a port that lists files declares fs, which its start writes them under before main runs: the manifest holds it, and where no line of the app asks for it the Permissions block shows it at the electron block of orivon.json; any other port declares fs where its own code uses files, and none where it asks for none`, withShim('electron/boot', async () => {
    const listed = await declared(writeFolder(electronSite({ 'static/a.txt': 'a\n' }, { files: ['static'] })))
    expect(listed.block).toMatch(/^ {2}fs\s+.*\borivon\.json:\d+$/m)
    expect(listed.capabilities).toHaveProperty('fs')
    const none = await declared(writeFolder(electronSite()))
    expect(none.block).not.toMatch(/^ {2}fs\s/m)
    expect(none.capabilities).not.toHaveProperty('fs')
    const asked = await declared(writeFolder(electronSite({ 'main.js': "const fs = require('node:fs')\nfs.readFileSync('notes.txt')\n" })))
    expect(asked.block).toMatch(/^ {2}fs\s+.*\bmain\.js:1$/m)
    expect(asked.capabilities).toHaveProperty('fs')
  }))

  const finds = where(/^An app that finds devices on the local network/)
  holds(`${finds} multicast and broadcast need the net.udp.discovery permission, as the shim's support.json says; detection does not add it, and the page's orivon.json puts it in the manifest`, withShim('support.json', async (context) => {
    await shimSays('dgram', 'createSocket', 'different', ['Multicast and broadcast need the `net.udp.discovery` permission', 'without them `addMembership` and `addSourceSpecificMembership` are `EACCES`'])(context)
    const main = "const dgram = require('node:dgram')\nconst socket = dgram.createSocket('udp4')\nsocket.bind(5353, () => socket.addMembership('224.0.0.251'))\n"
    const without = await declared(writeFolder(electronSite({ 'main.js': main })))
    expect(without.capabilities).not.toHaveProperty('net.udp.discovery')
    const written = JSON.parse(fenceWith('json', '"discovery"').body) as object
    const asked = await declared(writeFolder(electronSite({ 'main.js': main, 'orivon.json': JSON.stringify({ ...JSON.parse(electronSite()['orivon.json'] ?? '{}') as object, ...written }) })))
    expect(asked.capabilities).toHaveProperty('net.udp.discovery', true)
  }))
})

describe('what an app with more parts is given', () => {
  const parts = where(/^For `files`, `build` names each file main, the preload or a process reads/)
  holds(`${parts} build names each file main reads by a path its code writes, with the entry to add to files, as it names FreeTube's external player map and its PO token script`, withShim('electron/boot', async () => {
    const main = "const path = require('node:path')\nconst fs = require('node:fs')\nfs.readFileSync(path.join(__dirname, 'external-player-map.json'))\nfs.readFileSync(path.join(__dirname, 'botGuardScript.js'))\n"
    const files = electronSite({ 'main.js': main, 'external-player-map.json': '{}\n', 'botGuardScript.js': '// script\n' })
    const run = await runCli(writeFolder(files), ['build'])
    expect(run.code, run.text).toBe(0)
    for (const file of ['external-player-map.json', 'botGuardScript.js']) expect(run.text, file).toContain(words.electronUnlistedRead(file))
    const listed = await runCli(writeFolder(electronSite({ 'main.js': main, 'external-player-map.json': '{}\n', 'botGuardScript.js': '// script\n' }, { files: ['external-player-map.json', 'botGuardScript.js'] })), ['build'])
    expect(listed.text).not.toContain('electron.files does not list')
  }))

  const left = where(/^The plain copies of main, the preload and the processes are left out of the site/)
  const BUILT_MAIN = `${electronSite()['build.js'] ?? ''}fs.writeFileSync('dist/main.js', ${JSON.stringify(electronSite()['main.js'])})\nfs.writeFileSync('dist/preload.js', ${JSON.stringify(electronSite()['preload.js'])})\n`
  const desktop = (more: Record<string, string> = {}): Record<string, string> => {
    const { 'main.js': _main, 'preload.js': _preload, ...rest } = electronSite({ 'build.js': BUILT_MAIN, ...more }, { main: 'dist/main.js', preload: 'dist/preload.js' })
    return rest
  }
  holds(`${left} the plain copies of main and the preload that the app's build wrote beside its page are left out of the site, and one a page's script writes the path of stays`, withShim('electron/boot', async () => {
    const out = async (files: Record<string, string>): Promise<string[]> => {
      const dir = writeFolder(files)
      const run = await runCli(dir, ['build'])
      expect(run.code, run.text).toBe(0)
      return Object.keys(treeOf(join(dir, 'dist-orivon')))
    }
    expect((await out(desktop())).filter((path) => /^(?:main|preload)\.js$/.test(path))).toEqual([])
    const named = await out(desktop({ 'build.js': `${BUILT_MAIN}fs.writeFileSync('dist/page.js', 'window.preloadAt = new URL("preload.js", location.href)')\n` }))
    expect(named.filter((path) => /^(?:main|preload)\.js$/.test(path))).toEqual(['preload.js'])
  }))

  holds(`${where(/^A file listed in `files` stays beside its packed copy/)} a file listed in files stays a file of the site, and is packed as well`, withShim('electron/boot', async () => {
    const dir = writeFolder(electronSite({ 'dist/static/map.json': '{ "a": 1 }\n', 'build.js': `${electronSite()['build.js'] ?? ''}` }, { files: ['dist/static/map.json'] }))
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const out = treeOf(join(dir, 'dist-orivon'))
    expect(out['static/map.json']).toBe('{ "a": 1 }\n')
    expect(bootConfigOf(out)['files']).not.toBeNull()
  }))

  holds(`${where(/^A later window that loads one fails to load, with an error that names it/)} a later window that loads a page the folder holds and page does not list fails to load, with an error that names it (the shim's support.json row of BrowserWindow)`, shimSays('electron', 'BrowserWindow', 'different', ['Any other address fails to load (`did-fail-load`) with an error that names it']))

  const hidden = where(/^\| Opens a hidden window that works beside the main one/)
  holds(`${hidden} the hidden windows run beside the tab, each with its own Node modules and process: the shim's support.json says a listed page has its own runtime and modules, as a later window's page has`, shimSays('electron', 'WebContentsView', 'different', ['a page `orivon.json` lists, which has its own runtime and modules as a later window\'s page has']))

  const [, notCloned = 'the page names no message for what a window sends', notSerialized = 'the page names no message for what main sends'] = /throws `([^`]+)` when a window sends it and `([^`]+)` when main does/.exec(sourceOf('port-an-app')) ?? []
  holds(`${hidden} what a window and main send each other arrives as Electron's IPC copies it: an instance of a class as a plain object of its own data, a Buffer as a Uint8Array, and a function or a DOM node throws ${notCloned} when a window sends it and ${notSerialized} when main does (the shim's IPC bus, and the copy a hidden window's page makes of it: support.json says both)`, withShimSource(IPC_BUS, async (support) => {
    await expectIpcCopy(support, notCloned, notSerialized)
    expect(shimRowsOf('electron.ipcRenderer', 'send')[0]?.note).toContain('Their arguments are copied as Electron\'s IPC copies them, in the tab as in a hidden window')
  }))

  holds(`${where(/^An app with more parts names them in three more keys of `electron`/)} FreeTube needs files for the script its PO token runs in a WebContentsView: the table's WebContentsView row is a frame of the tab that a data: page scripts`, shimSays('electron', 'WebContentsView', 'different', ['a `data:` address of HTML, which main scripts with `executeJavaScript`']))

  const videos = where(/^FreeTube searches and shows its thumbnails in Orivon, and its videos do not play/)
  holds(`${videos} the page of FreeTube's WebContentsView is, in Orivon, a frame of the tab with an origin of its own, and baseURLForDataURL gives it only a base and the origin its requests are sent as (the shim's support.json row of WebContentsView)`, shimSays('electron', 'WebContentsView', 'different', [
    'A page in a frame of the tab, not a page of its own', 'A `data:` page has an origin of its own', "`baseURLForDataURL` gives it a `<base>` and the origin its requests are sent as",
    'a `data:` address of HTML, which main scripts with `executeJavaScript`', "A request carries `Origin` as the page's origin in Electron"
  ]))

  holds(`${videos} the permissions the page says change nothing, *.googlevideo.com:443 and www.google.com:443, are ones a manifest declares: it holds them as written beside FreeTube's others, and the manifest schema accepts them`, async () => {
    const connect = ['i.ytimg.com:443', 'yt3.ggpht.com:443', '*.googlevideo.com:443', 'www.google.com:443']
    const made = await manifestOf({ ...freetubeRenderer(), 'orivon.json': JSON.stringify({ ...JSON.parse(fence('json', '{\n  "electron"').body) as object, capabilities: { net: { https: { connect } } } }) })
    expect(problems(made.problems)).toEqual([])
    const held = (made.manifest.capabilities as { net: { https: { connect: string[] } } }).net.https.connect
    expect(held.slice(0, 4)).toEqual(connect)
    expect(held.slice(4).sort()).toEqual(['api.github.com:443', 'api.invidious.io:443', 'www.youtube.com:443'])
    expect(schemaIssues(made.manifest as unknown as Record<string, unknown>)).toEqual([])
    const sentence = sourceOf('port-an-app').split('\n').find((line) => line.startsWith('No permission in `orivon.json` changes it')) ?? ''
    for (const host of ['*.googlevideo.com:443', 'www.google.com:443']) expect(sentence, host).toContain(`\`${host}\``)
  })
})

describe('what init and detection read of an app, as the page says', () => {
  /** What `init` printed for an app of `main` and `files`, and what it wrote: the row labelled `label`, and the exit code. */
  const initOf = async (main: string, files: Readonly<Record<string, string>> = {}): Promise<{ dir: string, code: number | null, row: (label: string) => string[] | undefined }> => {
    const dir = writeFolder(appOf(main, files))
    const run = await runCli(dir, ['init'])
    return { dir, code: run.code, row: (label) => run.lines.find((line) => line.startsWith(`  ${label} `))?.trim().split(/ {3,}/) }
  }
  const OWN_SCHEME = [
    "const { app, BrowserWindow, net, protocol } = require('electron')",
    "const path = require('node:path')",
    'const BUILD_ROOT = `${__dirname}/..`',
    "app.whenReady().then(() => {",
    "  protocol.handle('app', (request) => { const file = path.normalize(`${BUILD_ROOT}/client-build/index.html`); return net.fetch(`file:///${file}`) })",
    "  new BrowserWindow({}).loadURL('app://actual/')",
    '})',
    ''
  ].join('\n')

  holds(`${where(/^\| `page` \| The page that window loads/)} for an app that serves its page over a scheme of its own, init takes the file the scheme's handler names, and says so`, async () => {
    const dir = writeFolder({ 'package.json': JSON.stringify({ name: 'app', version: '1.0.0', main: 'main/index.js', devDependencies: { electron: '43.4.0' } }), 'main/index.js': OWN_SCHEME, 'main/loading.html': '<!doctype html>\n' })
    const run = await runCli(dir, ['init'])
    expect(run.lines.find((line) => line.startsWith('  page '))?.trim().split(/ {3,}/)).toEqual(['page', 'client-build/index.html', words.electronPageScheme('app')])
    expect(run.code).toBe(0)
    expect(withoutInvite(JSON.parse(treeOf(dir)['orivon.json'] ?? 'null') as Record<string, unknown>)).toEqual({ electron: { main: 'main/index.js', page: 'client-build/index.html' } })
  })

  holds(`${where(/^`init` cannot find these, so you add them yourself/)} init cannot find a second window or a process of its own, and never writes them: the page it names is the first window's, and no processes key is written`, async () => {
    const main = [
      "const { app, BrowserWindow, utilityProcess } = require('electron')",
      "app.whenReady().then(() => {",
      "  new BrowserWindow({}).loadFile('index.html')",
      "  new BrowserWindow({ show: false }).loadFile('hidden.html')",
      "  utilityProcess.fork('server.js')",
      '})',
      ''
    ].join('\n')
    const made = await initOf(main, { 'index.html': '<!doctype html>\n', 'hidden.html': '<!doctype html>\n', 'server.js': 'process.title = "server"\n' })
    expect(made.code).toBe(0)
    expect(withoutInvite(JSON.parse(treeOf(made.dir)['orivon.json'] ?? 'null') as Record<string, unknown>)).toEqual({ electron: { main: 'main.js', page: 'index.html' } })
  })

  /** A package whose `browser` field turns its sockets off: a browser build of it opens none, and a build for Node opens both. */
  const SOCKETS_OFF = {
    'node_modules/swarm-client/package.json': JSON.stringify({ name: 'swarm-client', version: '1.0.0', main: 'index.js', browser: { './lib/sockets.js': false, net: false, dgram: false } }),
    'node_modules/swarm-client/index.js': "const sockets = require('./lib/sockets.js')\nmodule.exports = function start () { if (sockets) sockets() }\n",
    'node_modules/swarm-client/lib/sockets.js': "const net = require('net')\nconst dgram = require('dgram')\nmodule.exports = function () {\n  net.connect(6881, 'peer.example.com')\n  dgram.createSocket('udp4').bind(6771)\n}\n"
  }
  const rowsOf = (found: { rows: readonly { permission: string, value: string | null }[] }): string[] => found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`}`).filter((row) => row !== 'fs')

  holds(`${where(/^It reads the page as `build` bundles it, for Node/)} detection reads an Electron app's page as build bundles it, for Node, so a package that turns its sockets off for browsers still asks for them; an ordinary site's page is read as a browser takes it`, async () => {
    const app = await detected({ ...electronSite({ 'index.html': '<!doctype html>\n<script src="page.js"></script>\n', 'page.js': "require('swarm-client')()\n", ...SOCKETS_OFF }, { page: 'index.html' }) })
    expect(rowsOf(app)).toEqual(['net.tcp.connect peer.example.com:6881', 'net.udp.bind.network 6771'])
    const site = await detected({ 'orivon.json': '{}\n', 'index.html': '<!doctype html>\n<script type="module" src="page.js"></script>\n', 'page.js': "import start from 'swarm-client'\nstart()\n", ...SOCKETS_OFF })
    expect(rowsOf(site)).toEqual([])
  })

  holds(`${where(/^`build` reads the app after the app's own build has run/)} build reads the app after the app's own build has run, so the first build of a fresh clone declares what every later one does`, withShim('electron/boot', async () => {
    const build = [
      "const fs = require('node:fs')",
      "fs.mkdirSync('dist', { recursive: true })",
      "fs.writeFileSync('dist/index.html', '<!doctype html><html><body><script src=\"./page.js\"></script></body></html>')",
      "fs.writeFileSync('dist/page.js', \"fetch('https://api.example.org/list').then((answer) => answer.json())\")",
      ''
    ].join('\n')
    const files = { ...electronSite(), 'build.js': build }
    const dir = writeFolder(files)
    const manifest = (): string => treeOf(dir)['dist-orivon/.well-known/orivon.json'] ?? ''
    const first = await runCli(dir, ['build'])
    expect(first.code, first.text).toBe(0)
    const declared = manifest()
    expect((JSON.parse(declared) as { capabilities: { net: unknown } }).capabilities.net).toEqual({ https: { connect: ['api.example.org:443'] } })
    const second = await runCli(dir, ['build'])
    expect(second.code, second.text).toBe(0)
    expect(manifest()).toBe(declared)
  }))

  holds(`${where(/^A socket or a server a package keeps on a property/)} a socket or a server a package keeps on a property is read where the code opens it, in the same file, and a port the code takes from its caller is a warning that names the line and the key to add`, async () => {
    const announcer = "const dgram = require('dgram')\nclass Announcer {\n  constructor () { this.socket = dgram.createSocket('udp4') }\n  open () { this.socket.bind(6771) }\n}\nmodule.exports = Announcer\n"
    const pool = "const net = require('net')\nclass Pool {\n  constructor (owner) {\n    this.server = net.createServer()\n    this.server.listen(owner.port)\n  }\n}\nmodule.exports = Pool\n"
    const found = await detected(electronSite({
      'main.js': "const { app } = require('electron')\nconst Announcer = require('announcer')\nconst Pool = require('pool')\napp.whenReady().then(() => { new Announcer().open(); new Pool({ port: Number(process.argv[2]) }) })\n",
      'node_modules/announcer/package.json': JSON.stringify({ name: 'announcer', version: '1.0.0', main: 'index.js' }),
      'node_modules/announcer/index.js': announcer,
      'node_modules/pool/package.json': JSON.stringify({ name: 'pool', version: '1.0.0', main: 'index.js' }),
      'node_modules/pool/index.js': pool
    }))
    expect(found.rows.filter((row) => row.permission.startsWith('net.')).map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`)).toEqual(['net.udp.bind.network 6771 node_modules/announcer/index.js:4'])
    expect(found.warnings.map((one) => `${one.file}:${String(one.line)} ${one.text}`)).toEqual([`node_modules/pool/index.js:5 ${words.warnBuiltAddress('net.tcp.listen.network')}`])
  })

  const unnamed = where(/^A file a page or a package reads, or one read by a path the code builds, is not named/)
  holds(`${unnamed} build and init name a file main reads by a path written in its code, and not one a package reads or one read by a path the code builds`, async () => {
    const main = [
      "const { app, BrowserWindow } = require('electron')",
      "const fs = require('node:fs')",
      "const path = require('node:path')",
      "require('reader')",
      "app.whenReady().then(() => {",
      "  fs.readFileSync(path.join(__dirname, 'data', 'written.json'))",
      "  fs.readFileSync(path.join(__dirname, process.argv[2]))",
      "  new BrowserWindow({}).loadFile('index.html')",
      '})',
      ''
    ].join('\n')
    const reader = "const fs = require('node:fs')\nfs.readFileSync(require('node:path').join(__dirname, 'package.json'))\nfs.readFileSync(require('node:path').join(__dirname, '..', '..', 'data', 'by-package.json'))\n"
    const dir = writeFolder(appOf(main, { 'index.html': '<!doctype html>\n', 'data/written.json': '{}', 'data/built.json': '{}', 'data/by-package.json': '{}', 'node_modules/reader/package.json': '{ "name": "reader", "main": "index.js" }', 'node_modules/reader/index.js': reader }))
    const run = await runCli(dir, ['init'])
    const hints = run.lines.filter((line) => line.startsWith('hint '))
    expect(hints).toEqual([words.findingLine({ level: 'hint', file: 'main.js:6', what: words.electronUnlistedRead('data/written.json') })])
  })

  holds(`${where(/^\| Starts a process of its own, as Actual Budget does/)} a process that opens a SQLite database needs "crossOriginIsolated": true at the top of orivon.json: build says so for a process that holds the engine, and says nothing where the key is set`, withShim('electron/boot', async () => {
    const files = electronSite({ 'db.js': "import { DatabaseSync } from 'node:sqlite'\nexport const open = (file) => new DatabaseSync(file)\n" }, { processes: ['db.js'] })
    const said = `warning orivon.json: ${words.electronProcessIsolation('db.js')}`
    const without = await runCli(writeFolder(files), ['build'])
    expect(without.code, without.text).toBe(0)
    expect(without.lines).toContain(said)
    const dir = writeFolder({ ...files, 'orivon.json': JSON.stringify({ crossOriginIsolated: true, electron: JSON.parse(files['orivon.json'] ?? '{}').electron }) })
    const set = await runCli(dir, ['build'])
    expect(set.code, set.text).toBe(0)
    expect(set.lines).not.toContain(said)
    expect(JSON.parse(treeOf(dir)['dist-orivon/.well-known/orivon.json'] ?? 'null')).toMatchObject({ crossOriginIsolated: true })
  }))
})

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})
