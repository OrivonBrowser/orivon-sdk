// `orivon-sdk build`: the project's own build command run, its output copied to <out>/site as a site folder, the pages fitted,
// the manifest written from its source and the folder declared, and `build.json` written beside it.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { MAX_ASSET_BYTES } from '../src/synced/bundle-hash.ts'
import { MAX_BUNDLE_ENTRIES } from '../src/synced/canonical-path.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { run, temporary } from './bundle-support.ts'
import { BUILT, ENV, built, builtCopy, digestOf, folderDigest, handBuilt, snapshotOf, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const SCRIPT = 'document.getElementById("app").textContent = "built"'
const SCRIPT_FILE = 'index.inline.e5fa7f203110.js'
const BUNDLE_LINE = 'Bundle sha256:6fa643e7d7368a3b5545e3467fa83c0a96dfbb40a5866ff53681b93858ecebb6 · 5 files · 661 bytes'
const SOURCE = readFileSync(join(BUILT, 'orivon.json'), 'utf8')

describe('build, in the committed project', () => {
  it('runs the command, copies its output, moves the inline script into a file and prints four lines, the last the line hash prints', async () => {
    const { root, out } = await built()
    expect(out).toEqual([
      words.buildRunning('node make-site.mjs'),
      words.buildCopied('dist', 'out/site', 3),
      words.buildPrepared(1, 1, 0),
      BUNDLE_LINE
    ])
    expect(out[2]).toBe('Prepared 1 page: inline scripts moved into 1 file')
    expect(treeOf(join(root, 'out/site'))).toEqual(['.well-known/orivon-ddoc.json', '.well-known/orivon.json', 'assets/app.css', 'favicon.svg', 'index.html', SCRIPT_FILE])
    expect(readFileSync(join(root, 'out/site', SCRIPT_FILE), 'utf8')).toBe(SCRIPT)
    expect(readFileSync(join(root, 'out/site/index.html'), 'utf8')).toContain(`<script src="./${SCRIPT_FILE}"></script>`)
  })

  it('writes the manifest from the source: no $schema, the assets and every other byte as it was written', async () => {
    const { root } = await built()
    const written = readFileSync(join(root, 'out/site/.well-known/orivon.json'), 'utf8')
    expect(written).toBe(SOURCE.replace(/ {2}"\$schema": .*\n/, '').replace('"entry": "index.html",\n', `"entry": "index.html",\n  "assets": [\n    "assets/app.css",\n    "favicon.svg",\n    "${SCRIPT_FILE}"\n  ],\n`))
  })

  it('writes build.json: the version, the digests of the manifest source and of the output folder, and the bundle hash the line shows', async () => {
    const { root, out } = await built()
    const record = readFileSync(join(root, 'out/build.json'), 'utf8')
    expect(record).toBe(`${JSON.stringify({ sdk: SDK_VERSION, manifest: digestOf(SOURCE), output: folderDigest(join(root, 'dist')), gate: { mode: 'off' }, site: /sha256:[0-9a-f]{64}/.exec(out[3] as string)?.[0] }, null, 2)}\n`)
    expect(record).toMatch(/^\{\n {2}"sdk": "[^"]+",\n {2}"manifest": "sha256:[0-9a-f]{64}",\n {2}"output": "sha256:[0-9a-f]{64}",\n {2}"gate": \{\n {4}"mode": "off"\n {2}\},\n {2}"site": "sha256:[0-9a-f]{64}"\n\}\n$/)
  })

  it('leaves a folder hash --check, check and pack accept, with the bundle hash that hash prints', async () => {
    const { root, out } = await built()
    expect(await run(root, ENV, 'hash', '--check')).toMatchObject({ code: 0, out: [out[3]] })
    expect(await run(root, ENV, 'check')).toMatchObject({ code: 0 })
    const packed = await run(root, ENV, 'pack')
    expect(packed.code).toBe(0)
    expect(packed.out).toContain(`pkg-hash ${/sha256:[0-9a-f]{64}/.exec(out[3] as string)?.[0] as string}`)
    expect(existsSync(join(root, 'out/built-site-1.0.0.car'))).toBe(true)
  })

  it('gives the same bundle hash, the same build.json and the same folder when it runs again', async () => {
    const { root, out } = await built()
    const first = snapshotOf(join(root, 'out'))
    const again = await run(root, ENV, 'build')
    expect(again).toEqual({ code: 0, out, err: [] })
    expect(snapshotOf(join(root, 'out'))).toEqual(first)
  })

  it('leaves the output folder as the build wrote it, and writes nothing outside out', async () => {
    const root = builtCopy()
    await run(root, ENV, 'build')
    expect(treeOf(root).filter((path) => !path.startsWith('out/')).sort()).toEqual(['dist/assets/app.css', 'dist/favicon.svg', 'dist/index.html', 'make-site.mjs', 'orivon-sdk.json', 'orivon.json'])
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).toContain(`<script>${SCRIPT}</script>`)
  })
})

describe('build, when the command does not succeed', () => {
  it('ends with the exit code of the command and one sentence, and writes nothing', async () => {
    const root = builtCopy()
    writeFileSync(join(root, 'fail.mjs'), 'process.exit(3)\n')
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node fail.mjs', output: 'dist' } }))
    expect(await run(root, ENV, 'build')).toEqual({ code: 3, out: [words.buildRunning('node fail.mjs'), `problem orivon-sdk.json: ${words.buildCommandFailed('node fail.mjs', 3)}`], err: [] })
    expect(existsSync(join(root, 'out'))).toBe(false)
  })

  it('leaves the site folder and the record of the last build as they were', async () => {
    const { root } = await built()
    const before = snapshotOf(join(root, 'out'))
    writeFileSync(join(root, 'fail.mjs'), 'process.exit(1)\n')
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node fail.mjs', output: 'dist' } }))
    expect((await run(root, ENV, 'build')).code).toBe(1)
    expect(snapshotOf(join(root, 'out'))).toEqual(before)
  })

  it('ends with the exit code of the shell when the command is not found', async () => {
    const root = builtCopy()
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'orivon-sdk-no-such-tool', output: 'dist' } }))
    const ran = await run(root, ENV, 'build')
    expect(ran.code).toBeGreaterThan(0)
    expect(ran.out).toEqual([words.buildRunning('orivon-sdk-no-such-tool'), `problem orivon-sdk.json: ${words.buildCommandFailed('orivon-sdk-no-such-tool', ran.code)}`])
  })

  it('says that a command which ends without writing the output folder wrote nothing there', async () => {
    const root = builtCopy()
    writeFileSync(join(root, 'nothing.mjs'), '')
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node nothing.mjs', output: 'dist' } }))
    expect(await run(root, ENV, 'build')).toEqual({ code: 1, out: [words.buildRunning('node nothing.mjs'), `problem dist: ${words.buildNoOutput}`], err: [] })
    expect(existsSync(join(root, 'out'))).toBe(false)
  })
})

describe('build --no-run', () => {
  it('builds from an output already there, running no command, even one that would fail', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<html><head><title>x</title></head><body>hi</body></html>\n' })
    writeFileSync(join(root, 'fail.mjs'), 'process.exit(3)\n')
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node fail.mjs', output: 'dist' }, gate: 'off' }))
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(ran.out).toEqual([words.buildCopied('dist', 'out/site', 1), words.buildPrepared(1, 0, 0), expect.stringMatching(/^Bundle sha256:[0-9a-f]{64} · 2 files · \d+ bytes$/)])
    expect(treeOf(join(root, 'out'))).toContain('build.json')
  })

  it('says in one sentence that there is no output to build from, writing nothing', async () => {
    const root = builtCopy()
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem dist: ${words.buildNoOutputNoRun}`], err: [] })
    expect(existsSync(join(root, 'out'))).toBe(false)
  })
})

describe('build, when the output is not a site folder', () => {
  it('names a symbolic link and writes nothing', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n' })
    symlinkSync('index.html', join(root, 'dist', 'link.html'))
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem dist/link.html: ${words.walkSymlink}`], err: [] })
    expect(existsSync(join(root, 'out'))).toBe(false)
  })

  it('names the entry page the manifest names when the output holds none', async () => {
    const root = handBuilt({ 'main.html': '<!doctype html>\n<title>x</title>\n' })
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem dist: ${words.buildNoEntry('index.html')}`], err: [] })
    writeFileSync(join(root, 'orivon.json'), SOURCE.replace('"index.html"', '"main.html"'))
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
  })

  it('refuses a file larger than the browser takes of a bundle, naming it from the project', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n', 'big.bin': '' })
    truncateSync(join(root, 'dist', 'big.bin'), MAX_ASSET_BYTES + 1)
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem dist/big.bin: ${words.limitAsset('/big.bin', MAX_ASSET_BYTES + 1, MAX_ASSET_BYTES)}`], err: [] })
    expect(existsSync(join(root, 'out'))).toBe(false)
  })

  it('names the output folder, not a file, for a limit of the whole bundle', async () => {
    const many = Object.fromEntries(Array.from({ length: MAX_BUNDLE_ENTRIES }, (_, at) => [`f${String(at)}.txt`, 'x']))
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n', ...many })
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem dist: ${words.limitEntries(MAX_BUNDLE_ENTRIES + 1, MAX_BUNDLE_ENTRIES)}`], err: [] })
  })

  it('refuses a name the browser refuses on every platform, as hash does, with the path from the project', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n', 'a|b.txt': 'x' })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toMatch(/^problem dist\/a\|b\.txt: has a name the browser refuses/)
  })
})

describe('build, with a manifest source', () => {
  it('names a source that is missing, and the file the manifest key can name instead', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n' })
    rmSync(join(root, 'orivon.json'))
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem orivon.json: ${words.buildSourceMissing}`], err: [] })
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node make-site.mjs', output: 'dist' }, manifest: 'web/manifest.json' }))
    expect((await run(root, ENV, 'build', '--no-run')).out).toEqual([`problem web/manifest.json: ${words.buildSourceMissing}`])
  })

  it('reads the file the manifest key names, wherever it is in the project', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n' })
    mkdirSync(join(root, 'web'))
    writeFileSync(join(root, 'web', 'manifest.json'), SOURCE.replace('built-site', 'web-site'))
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node make-site.mjs', output: 'dist' }, manifest: 'web/manifest.json' }))
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
    expect(readFileSync(join(root, 'out/site/.well-known/orivon.json'), 'utf8')).toContain('"id": "web-site"')
  })

  it('refuses a source that has assets, which the command writes', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n' })
    writeFileSync(join(root, 'orivon.json'), SOURCE.replace('"capabilities"', '"assets": ["a.css"],\n  "capabilities"'))
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem orivon.json: ${words.buildSourceAssets}`], err: [] })
    expect(existsSync(join(root, 'out'))).toBe(false)
  })

  it('reads a source that is not JSON as the manifest of a site is read, naming the source', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n' })
    writeFileSync(join(root, 'orivon.json'), '{ "id": ')
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([expect.stringMatching(/^problem orivon\.json: is not valid JSON, at line 1 column /)])
  })

  it('keeps a byte order mark, and the line ends, of a source written on Windows', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n' })
    writeFileSync(join(root, 'orivon.json'), `﻿${SOURCE.replace(/\n/g, '\r\n')}`)
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
    const written = readFileSync(join(root, 'out/site/.well-known/orivon.json'), 'utf8')
    expect(written.startsWith('﻿{\r\n  "orivonApiVersion"')).toBe(true)
  })

  it('replaces a manifest the build output holds, as a public/ folder copies one, and says which one is read', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<title>x</title>\n', '.well-known/orivon.json': '{"id": "from-public"}' })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(ran.out.slice(0, 2)).toEqual([words.buildCopied('dist', 'out/site', 1), `hint dist/.well-known/orivon.json: ${words.buildManifestReplaced('orivon.json')}`])
    expect(readFileSync(join(root, 'out/site/.well-known/orivon.json'), 'utf8')).toContain('"id": "built-site"')
    expect(readFileSync(join(root, 'dist/.well-known/orivon.json'), 'utf8')).toBe('{"id": "from-public"}')
  })
})

describe('build, when the pages cannot be fitted', () => {
  it('leaves the site folder and the record of the last build as they were, and no folder of its own', async () => {
    const { root } = await built()
    const before = snapshotOf(join(root, 'out'))
    const taken = `index.inline.${createHash('sha256').update(SCRIPT).digest('hex').slice(0, 12)}.js`
    writeFileSync(join(root, 'dist', taken), 'other content')
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem ${taken}: ${words.pageFileTaken}`], err: [] })
    expect(snapshotOf(join(root, 'out'))).toEqual(before)
  })
})

describe('build, when the folder cannot be declared once it is made', () => {
  it.skipIf(process.platform !== 'linux')('leaves the new site folder with a record that says it is not finished, so the next command says to build again and the next build replaces it', async () => {
    const { root } = await built()
    writeFileSync(join(root, 'dist', 'INDEX.INLINE.E5FA7F203110.JS'), 'x')
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([expect.stringMatching(/^problem index\.inline\.e5fa7f203110\.js: paths collide /)])
    expect(readFileSync(join(root, 'out/build.json'), 'utf8')).toBe('{\n  "unfinished": true\n}\n')
    expect(existsSync(join(root, 'out/site/index.html'))).toBe(true)
    expect(await run(root, ENV, 'check')).toEqual({ code: 1, out: [`problem out/build.json: ${words.buildUnfinished}`], err: [] })
    rmSync(join(root, 'dist', 'INDEX.INLINE.E5FA7F203110.JS'))
    expect((await run(root, ENV, 'build', '--no-run')).out.at(-1)).toBe(BUNDLE_LINE)
  })
})

describe('build, when a folder stands where the site folder goes', () => {
  it('refuses to replace a folder no build made, before the command runs, and leaves it as it was', async () => {
    const root = builtCopy()
    writeFiles(join(root, 'out/site'), { 'notes.txt': 'mine' })
    expect(await run(root, ENV, 'build')).toEqual({ code: 1, out: [`problem out/site: ${words.buildSiteNotBuilt('out/build.json')}`], err: [] })
    expect(snapshotOf(join(root, 'out'))).toEqual({ 'site/notes.txt': 'mine' })
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })

  it('refuses a file of that name the same way, and with --no-run', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html><title>t</title>' })
    writeFiles(join(root, 'out'), { site: 'not a folder' })
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem out/site: ${words.buildSiteNotBuilt('out/build.json')}`], err: [] })
    expect(readFileSync(join(root, 'out/site'), 'utf8')).toBe('not a folder')
  })

  it('replaces the folder a build made, whatever was put in it since', async () => {
    const { root } = await built()
    writeFileSync(join(root, 'out/site/stray.txt'), 'left by hand')
    expect((await run(root, ENV, 'build')).out.at(-1)).toBe(BUNDLE_LINE)
    expect(existsSync(join(root, 'out/site/stray.txt'))).toBe(false)
  })
})

describe('build, the lines it prints about the pages', () => {
  const PAGE = (head: string, body = ''): string => `<!doctype html>\n<html>\n<head>\n${head}\n</head>\n<body>${body}</body>\n</html>\n`
  const bundleLine = expect.stringMatching(/^Bundle sha256:[0-9a-f]{64} · \d+ files · \d+ bytes$/)

  it('says that nothing was moved when the page runs no inline script, and that every page fits when the link is written already', async () => {
    const link = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
    const root = handBuilt({ 'index.html': PAGE('<title>x</title>'), 'about/index.html': PAGE('<title>y</title>') })
    expect((await run(root, ENV, 'build', '--no-run')).out.slice(1, 2)).toEqual(['Prepared 2 pages: nothing to move, the link to the manifest written'])
    const fitted = handBuilt({ 'index.html': PAGE(`<title>x</title>\n${link}`) })
    expect((await run(fitted, ENV, 'build', '--no-run')).out.slice(1, 2)).toEqual([words.buildAllFit(1)])
    expect(words.buildAllFit(1)).toBe('The page already fits, with the link to the manifest written')
    expect(words.buildAllFit(3)).toBe('All 3 pages already fit, with the link to the manifest written')
  })

  it('counts the files the inline scripts and the on... attributes were moved into', async () => {
    const root = handBuilt({ 'index.html': PAGE('<script>a()</script>\n<script>b()</script>', '<button onclick="go()">x</button>') })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out.slice(1, 3)).toEqual(['Prepared 1 page: inline scripts moved into 2 files and on... attributes moved into 1 file', expect.stringMatching(/^hint index\.html: 1 on\.\.\. attribute was moved into /)])
  })

  it('says there is no page when the output holds none', async () => {
    const root = handBuilt({ 'app.js': 'export {}\n' })
    writeFileSync(join(root, 'orivon.json'), SOURCE.replace('"index.html"', '"app.js"'))
    expect((await run(root, ENV, 'build', '--no-run')).out).toEqual([words.buildCopied('dist', 'out/site', 1), words.buildNoPages, bundleLine])
  })

  it('prints a warning of the fitting last, after the line about the pages and before the hash line, where a developer cannot miss it', async () => {
    const root = handBuilt({ 'index.html': PAGE('<script type="importmap">{"imports": {}}</script>\n<script>a()</script>') })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out).toEqual([words.buildCopied('dist', 'out/site', 1), words.buildPrepared(1, 1, 0), `warning index.html: ${words.pageImportMap(4)}`, bundleLine])
  })

  it('says an on... attribute inside a <template> that declares a shadow root in the same place, and moves nothing for it', async () => {
    const root = handBuilt({ 'index.html': PAGE('<title>x</title>', '\n<div><template shadowrootmode="open"><button onclick="go()">x</button></template></div>\n') })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out).toEqual([words.buildCopied('dist', 'out/site', 1), words.buildPrepared(1, 0, 0), `warning index.html: ${words.pageShadowHandler(7, 'button', 'onclick')}`, bundleLine])
    expect(readFileSync(join(root, 'out/site/index.html'), 'utf8')).toContain('<template shadowrootmode="open"><button onclick="go()">x</button></template>')
    expect(treeOf(join(root, 'out/site'))).toEqual(['.well-known/orivon-ddoc.json', '.well-known/orivon.json', 'index.html'])
  })

  it('moves an on... attribute inside a <template> as any element\'s is, counts its file, and hints how many of the moved ones are in a template, right after the hint of the file', async () => {
    const root = handBuilt({ 'index.html': PAGE('<title>x</title>', '\n<template><button onclick="go()">x</button></template>\n') })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out).toEqual([
      words.buildCopied('dist', 'out/site', 1),
      words.buildPrepared(1, 0, 1),
      expect.stringMatching(/^hint index\.html: 1 on\.\.\. attribute was moved into index\.early\.[0-9a-f]{12}\.js, which sets it/),
      `hint index.html: ${words.pageTemplateRows(1)}`,
      bundleLine
    ])
    const page = readFileSync(join(root, 'out/site/index.html'), 'utf8')
    expect(page).toMatch(/<template><button data-orivon-on="[0-9a-f]{16}">x<\/button><\/template>/)
    expect(page).not.toContain('onclick')
    expect(treeOf(join(root, 'out/site')).filter((file) => /\.(early|handlers)\./.test(file))).toHaveLength(1)
  })

  it('says the scripts nothing moves in the same place, and moves nothing for them', async () => {
    const scripts = '\n<svg><script>a()</script></svg>\n<template><script>b()</script></template>\n<script src="data:text/javascript,c()"></script>\n'
    const root = handBuilt({ 'index.html': PAGE('<title>x</title>', scripts) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out).toEqual([
      words.buildCopied('dist', 'out/site', 1),
      words.buildPrepared(1, 0, 0),
      `warning index.html: ${words.pageSvgScript(7)}`,
      `warning index.html: ${words.pageTemplateScript(8, 'src')}`,
      `warning index.html: ${words.pageDataScript(9, 'src')}`,
      bundleLine
    ])
    const written = readFileSync(join(root, 'out/site/index.html'), 'utf8')
    for (const kept of ['<svg><script>a()</script></svg>', '<template><script>b()</script></template>', '<script src="data:text/javascript,c()"></script>']) expect(written).toContain(kept)
    expect(treeOf(join(root, 'out/site'))).toEqual(['.well-known/orivon-ddoc.json', '.well-known/orivon.json', 'index.html'])
  })

  it('says a frame written in a srcdoc that holds a script, an <object> and an <embed> in the same place, and moves nothing for them', async () => {
    const markup = '\n<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>\n<object data="pic.svg"></object>\n<embed src="pic.svg">\n'
    const root = handBuilt({ 'index.html': PAGE('<title>x</title>', markup), 'pic.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out).toEqual([
      words.buildCopied('dist', 'out/site', 2),
      words.buildPrepared(1, 0, 0),
      `warning index.html: ${words.pageFrame(7, 'srcdoc', ['script'], false)}`,
      `warning index.html: ${words.pageObject(8)}`,
      `warning index.html: ${words.pageEmbed(9)}`,
      bundleLine
    ])
    const written = readFileSync(join(root, 'out/site/index.html'), 'utf8')
    for (const kept of ['<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>', '<object data="pic.svg"></object>', '<embed src="pic.svg">']) expect(written).toContain(kept)
    expect(treeOf(join(root, 'out/site'))).toEqual(['.well-known/orivon-ddoc.json', '.well-known/orivon.json', 'index.html', 'pic.svg'])
  })
})

describe('build, the command it runs', () => {
  it('passes the output and the errors of the command through, untouched and in the order it printed them', () => {
    const root = builtCopy()
    writeFileSync(join(root, 'make-site.mjs'), `${readFileSync(join(BUILT, 'make-site.mjs'), 'utf8')}console.log('from the build')\nconsole.error('warning from the build')\n`)
    const bin = fileURLToPath(new URL('../bin/orivon-sdk.js', import.meta.url))
    const ran = spawnSync(process.execPath, [bin, 'build'], { cwd: root, env: ENV, encoding: 'utf8' })
    expect(ran.status).toBe(0)
    expect(ran.stdout.split('\n').slice(0, 3)).toEqual([words.buildRunning('node make-site.mjs'), 'from the build', words.buildCopied('dist', 'out/site', 3)])
    expect(ran.stderr).toBe('warning from the build\n')
  })

  it.skipIf(process.platform === 'win32')('finds a tool of the project\'s node_modules/.bin first', async () => {
    const root = builtCopy()
    mkdirSync(join(root, 'node_modules', '.bin'), { recursive: true })
    writeFileSync(join(root, 'node_modules/.bin/make-the-site'), '#!/bin/sh\nexec node make-site.mjs\n')
    chmodSync(join(root, 'node_modules/.bin/make-the-site'), 0o755)
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'make-the-site', output: 'dist' } }))
    expect((await run(root, ENV, 'build')).code).toBe(0)
    expect(existsSync(join(root, 'out/site/index.html'))).toBe(true)
  })

  it('leaves NODE_ENV as the developer has it, set or not', async () => {
    const root = builtCopy()
    writeFileSync(join(root, 'make-site.mjs'), `${readFileSync(join(BUILT, 'make-site.mjs'), 'utf8')}writeFileSync('dist/env.txt', process.env.NODE_ENV ?? 'unset')\n`)
    await run(root, ENV, 'build')
    expect(readFileSync(join(root, 'dist/env.txt'), 'utf8')).toBe('unset')
    await run(root, { ...ENV, NODE_ENV: 'staging' }, 'build')
    expect(readFileSync(join(root, 'dist/env.txt'), 'utf8')).toBe('staging')
  })

  it('runs in the folder of the project file, wherever the command line is run from', async () => {
    const root = builtCopy()
    mkdirSync(join(root, 'elsewhere'))
    const ran = await run(join(root, 'elsewhere'), ENV, 'build', '--config', root)
    expect(ran.code).toBe(0)
    expect(existsSync(join(root, 'out/site/index.html'))).toBe(true)
  })
})

describe('build, in a project with no build section', () => {
  it('says in one sentence that its site folder is used as it is and hash declares it, exit 0, and writes nothing', async () => {
    const root = temporary()
    writeFiles(root, { 'orivon-sdk.json': '{ "sdk": 1 }\n', 'site/.well-known/orivon.json': SOURCE, 'site/index.html': '<!doctype html>\n<title>x</title>\n' })
    const before = snapshotOf(root)
    expect(await run(root, ENV, 'build')).toEqual({ code: 0, out: [words.buildNone('site')], err: [] })
    expect(snapshotOf(root)).toEqual(before)
  })

  it('names the project file when it is not readable, as every command does', async () => {
    expect(await run(temporary(), ENV, 'build')).toEqual({ code: 1, out: [`problem orivon-sdk.json: ${words.configMissing()}`], err: [] })
  })
})

describe('build, its command line', () => {
  it('takes --no-run and --config and nothing else', async () => {
    expect(await run(builtCopy(), ENV, 'build', '--watch')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownOption('build', '--watch'))] })
    expect(await run(builtCopy(), ENV, 'build', 'dist')).toEqual({ code: 2, out: [], err: [words.usageError(words.unexpectedArgument('build', 'dist'))] })
  })
})
