// docs/build/port-an-app.mdx held to the SDK: the command lines, what `init` prints and writes for an Electron app, the keys of the
// `electron` block, what `start` and `build` print and write for one, and `isOrivon`.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, vi } from 'vitest'
import { brokenLinks, compilerIssues, lineOf, orivonSdkExports, reportMemberRows, schemaIssues, withShim } from './docs-pages-checks.ts'
import { electronSite, freetubeConfig, freetubeProject } from './docs-pages-fixtures.ts'
import { expectDefaultThenFull } from './docs-pages-report.ts'
import { at, atPort, blockAfter, bootConfigOf, commandTable, composed, fails, holds, pageOf, projectOf, rowAt, runCli, startOutput, treeOf, whileServing, writeFolder } from './docs-pages-support.ts'
import { FIXTURES } from './support.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { detect } from '../src/detect/index.ts'
import { loadProject } from '../src/project.ts'
import * as words from '../src/words.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('port-an-app')
/** `port-an-app.mdx:<line>` of the line that matches `needle`. */
const where = (needle: RegExp): string => lineOf('port-an-app', needle)
const fence = (lang: string, first: string) => {
  const found = page.fences.find((candidate) => candidate.lang === lang && candidate.body.startsWith(first))
  if (found === undefined) throw new Error(`port-an-app.mdx has no ${lang} block that starts ${first}`)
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

  holds(`${at(found)} prints what it found, byte for byte`, async () => {
    const run = await runCli(writeFolder(freetubeConfig()), ['init'])
    expect(run.text.slice(run.text.indexOf('Electron app found')).trimEnd()).toBe(found.body)
  })

  holds(`${at(written)} writes orivon.json with the block's electron keys, and changes nothing else`, async () => {
    const dir = writeFolder(freetubeConfig())
    const before = treeOf(dir)
    await runCli(dir, ['init'])
    const { 'orivon.json': file, ...rest } = treeOf(dir)
    expect(JSON.parse(file ?? 'null')).toEqual(JSON.parse(written.body))
    expect(rest).toEqual(before)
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
  })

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
    const [started, built] = await Promise.all([startOutput(freetubeProject()), runCli(writeFolder(freetubeProject()), ['build'], undefined, 60_000)])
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
    runInNewContext(out[script] ?? '', { window })
    expect(window['joined'], 'it runs with no boot and no runtime before it').toBe('a/b')
  }))
})

describe('permissions', () => {
  const block = fence('json', '{\n  "capabilities"')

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

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})
