// An audio worklet made from text: what detection takes for one, the two scripts a site is given, the page that loads the first
// ahead of its own code, and the page's own policy. That such a worklet then runs is the shim's to test, in a browser.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import { detect } from '../src/detect/index.ts'
import type { Detection } from '../src/detect/types.ts'
import { RELOAD_TAG } from '../src/dev/proxy-reload.ts'
import { holdPage } from '../src/electron/page-hold.ts'
import { hint, problem, warning } from '../src/findings.ts'
import { letWorkletsLoad, placeWorklets, widenedForWorklets, workletHook } from '../src/worklets.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { run } from './bundle-support.ts'
import { bootShim, filesIn } from './electron-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

const TAG = '<script src="orivon-worklet/page.js"></script>'
const PAGE = '<!doctype html>\n<html>\n<head>\n  <title>Synth</title>\n  <script type="module" src="synth.js"></script>\n</head>\n<body></body>\n</html>\n'
const SCRIPTS = { 'orivon-worklet/page.js': '// the page\'s\n', 'orivon-worklet/run.js': '// the worklet\'s\n' }
const FROM_TEXT = 'const url = URL.createObjectURL(new Blob([code]))\nexport const add = (context) => context.audioWorklet.addModule(url)\n'

/** A stand-in for the shim's package with the two scripts of a worklet. */
function workletShim (): string {
  const shim = bootShim()
  const manifest = JSON.parse(readFileSync(join(shim, 'package.json'), 'utf8')) as { exports: Record<string, string> }
  Object.assign(manifest.exports, { './worklet/page': './dist/worklet/page.js', './worklet/run': './dist/worklet/run.js' })
  return writeFiles(shim, { 'package.json': JSON.stringify(manifest), 'dist/worklet/page.js': SCRIPTS['orivon-worklet/page.js'], 'dist/worklet/run.js': SCRIPTS['orivon-worklet/run.js'] })
}

const siteOf = (files: Readonly<Record<string, string>>): ReturnType<typeof projectOf> => projectOf({ 'package.json': '{ "name": "synth", "version": "1.0.0" }\n', 'orivon.json': '{ "name": "Synth" }\n', 'index.html': PAGE, ...files })
const workletOf = async (files: Readonly<Record<string, string>>): Promise<Detection['worklet']> => (await detect(siteOf(files))).worklet

describe('what detection takes for a worklet made from text', () => {
  it('is code of the page that loads a module into a worklet where some code makes an address of a Blob', async () => {
    expect(await workletOf({ 'synth.js': FROM_TEXT })).toEqual({ file: 'synth.js', line: 2 })
    expect(await workletOf({ 'synth.js': 'import { add } from "./add.js"\nadd(URL.createObjectURL(blob))\n', 'add.js': 'export const add = (url) => worklet.addModule(url)\n' })).toEqual({ file: 'add.js', line: 1 })
  })

  it('is a package\'s code too, named by the project\'s own file where one does it', async () => {
    const package_ = { 'node_modules/synth-kit/package.json': '{ "name": "synth-kit", "version": "1.0.0", "type": "module", "main": "index.js" }\n', 'node_modules/synth-kit/index.js': FROM_TEXT }
    expect(await workletOf({ ...package_, 'synth.js': 'import { add } from "synth-kit"\nadd()\n' })).toEqual({ file: 'node_modules/synth-kit/index.js', line: 2 })
    expect(await workletOf({ ...package_, 'synth.js': 'import { add } from "synth-kit"\nworklet.addModule(add)\n' })).toEqual({ file: 'synth.js', line: 2 })
  })

  it('is not a worklet that is a file of the site, nor an address of a Blob alone', async () => {
    expect(await workletOf({ 'synth.js': 'context.audioWorklet.addModule("worklet.js")\n' })).toBeUndefined()
    expect(await workletOf({ 'synth.js': 'image.src = URL.createObjectURL(blob)\n' })).toBeUndefined()
  })

  it('is found again from the cache', async () => {
    const project = siteOf({ 'synth.js': FROM_TEXT })
    const first = await detect(project)
    expect(first.worklet).toEqual({ file: 'synth.js', line: 2 })
    expect(await detect(project)).toEqual(first)
  })
})

describe('the tag in a page', () => {
  it('stands ahead of the page\'s own code, and is placed once', () => {
    const { text, findings } = letWorkletsLoad(PAGE, 'index.html')
    expect(text).toBe(PAGE.replace('  <script type="module"', `  ${TAG}\n  <script type="module"`))
    expect(findings).toEqual([])
    expect(letWorkletsLoad(text, 'index.html')).toEqual({ text, findings: [] })
  })

  it('stands behind the boot of an Electron app and ahead of its held scripts, and behind what start puts in a page', () => {
    const held = holdPage(PAGE, 'index.html', 'orivon-electron/boot.0a1b2c3d.js').text
    const tags = (text: string): string[] => [...text.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="\/?([^"]*)"/g)].map((found) => found[1] ?? '')
    expect(tags(letWorkletsLoad(held, 'index.html').text)).toEqual(['orivon-electron/boot.0a1b2c3d.js', 'orivon-worklet/page.js', 'synth.js', 'synth.js', '.well-known/orivon.json'])
    const reloading = fitPage(held, 'index.html', { form: 'relative', aheadOfCode: RELOAD_TAG, placedScript: 'orivon-start/reload.js' }).text
    expect(tags(letWorkletsLoad(reloading, 'index.html').text).slice(0, 3)).toEqual(['orivon-start/reload.js', 'orivon-electron/boot.0a1b2c3d.js', 'orivon-worklet/page.js'])
  })

  it('leaves the visitor page\'s tags first when the page is fitted', () => {
    const fitted = fitPage(letWorkletsLoad(PAGE, 'index.html').text, 'index.html', visitorOptions({ mode: 'page', waits: false, invite: {} } as unknown as Parameters<typeof visitorOptions>[0]))
    const at = (name: string): number => fitted.text.indexOf(name)
    expect(at('orivon-gate/')).toBeGreaterThan(-1)
    expect(at('orivon-gate/')).toBeLessThan(at('orivon-worklet/'))
    expect(at('orivon-worklet/')).toBeLessThan(at('synth.js'))
  })

  it('climbs to the site\'s root from a page in a folder, and takes the root form where the page\'s own code does', () => {
    expect(letWorkletsLoad(PAGE, 'rooms/one/index.html').text).toContain('<script src="../../orivon-worklet/page.js"></script>')
    expect(letWorkletsLoad(PAGE.replace('"synth.js"', '"/synth.js"'), 'index.html').text).toContain('<script src="/orivon-worklet/page.js"></script>')
  })

  it.each([
    ['runs no script', '<!doctype html><title>About</title><p>no code</p>'],
    ['has a base outside the site', PAGE.replace('<head>', '<head>\n  <base href="https://cdn.example/">')],
    ['holds a policy and no script', '<!doctype html><meta http-equiv="Content-Security-Policy" content="script-src blob:">']
  ])('is not in a page that %s', (_what, text) => { expect(letWorkletsLoad(text, 'index.html')).toEqual({ text, findings: [] }) })
})

describe('the page\'s own policy', () => {
  it('may evaluate where its scripts may come from a blob:', () => {
    expect(widenedForWorklets("default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'")).toEqual({
      policy: "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval' 'unsafe-eval'", added: ["script-src 'unsafe-eval'"]
    })
    expect(widenedForWorklets("default-src 'self' blob:").policy).toBe("default-src 'self' blob:; script-src 'self' blob: 'unsafe-eval'")
    expect(widenedForWorklets('script-src blob:').policy).toBe("script-src blob: 'unsafe-eval' 'self'")
    expect(widenedForWorklets("script-src 'self'; script-src-elem blob:").policy).toBe("script-src 'self' 'unsafe-eval'; script-src-elem blob: 'self'")
  })

  it.each([
    "script-src 'self'",
    "default-src 'self'; worker-src blob:; img-src blob:",
    "default-src 'self' blob:; script-src 'self'",
    "script-src 'self' blob: 'unsafe-eval'",
    "img-src 'self'",
    ''
  ])('is left as it is where it runs none, or may already: %s', (policy) => { expect(widenedForWorklets(policy)).toEqual({ policy, added: [] }) })

  it('is changed with a hint at its line', () => {
    const page = PAGE.replace('<head>', '<head>\n  <meta http-equiv="Content-Security-Policy" content="script-src \'self\' blob:">')
    const { text, findings } = letWorkletsLoad(page, 'index.html')
    expect(text).toContain('content="script-src \'self\' blob: \'unsafe-eval\'"')
    expect(findings).toEqual([hint('index.html', words.workletPagePolicy(4, ["script-src 'unsafe-eval'"]))])
  })
})

const found = (worklet?: Detection['worklet']): Detection => ({ uses: [], rows: [], capabilities: {}, warnings: [], ...(worklet === undefined ? {} : { worklet }) })
const PLACE = { file: 'src/synth.ts', line: 12 }

describe('the scripts in a built site', () => {
  it('stand in a folder of their own, with the tag in each page that runs a script and one hint', () => {
    const dir = writeFiles(folder(), { 'index.html': PAGE, 'rooms/index.html': PAGE, 'about.html': '<!doctype html><title>About</title>', 'synth.js': FROM_TEXT })
    expect(placeWorklets({ detected: found(PLACE), dir, shim: workletShim() })).toEqual([hint('src/synth.ts:12', words.workletPlaced(2))])
    expect(filesIn(dir)).toEqual(['about.html', 'index.html', 'orivon-worklet/page.js', 'orivon-worklet/run.js', 'rooms/index.html', 'synth.js'])
    for (const [path, text] of Object.entries(SCRIPTS)) expect(readFileSync(join(dir, path), 'utf8')).toBe(text)
    expect(readFileSync(join(dir, 'about.html'), 'utf8')).not.toContain('orivon-worklet')
    expect(readFileSync(join(dir, 'rooms/index.html'), 'utf8')).toContain('<script src="../orivon-worklet/page.js"></script>')
  })

  it('are in none whose code makes no such worklet, and in none with a shim that has none, which is said', () => {
    for (const [detected, shim, said] of [[found(), workletShim(), undefined], [found(PLACE), bootShim(), 'none']] as const) {
      const dir = writeFiles(folder(), { 'index.html': PAGE })
      expect(placeWorklets({ detected, dir, shim })).toEqual(said === undefined ? [] : [warning('src/synth.ts:12', words.workletShimNone(shim))])
      expect(filesIn(dir)).toEqual(['index.html'])
      expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(PAGE)
    }
  })

  it('take no place of a file of the site\'s own', () => {
    const dir = writeFiles(folder(), { 'index.html': PAGE, 'orivon-worklet/run.js': 'mine()\n' })
    expect(placeWorklets({ detected: found(PLACE), dir, shim: workletShim() })).toEqual([problem('orivon-worklet/run.js', words.pageFileTaken)])
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(PAGE)
  })

  it('are there after orivon-sdk build, in the site and in its manifest, and a site with no such worklet has neither', async () => {
    const shim = workletShim()
    for (const [code, placed] of [[FROM_TEXT, true], ['document.title = "plain"\n', false]] as const) {
      const project = siteOf({ 'synth.js': code })
      const ran = await run(project.dir, { ...process.env, ORIVON_SHIM_ROOT: shim }, 'build')
      expect(ran.code, ran.err.concat(ran.out).join('\n')).toBe(0)
      const site = project.outDir
      expect(existsSync(join(site, 'orivon-worklet/run.js'))).toBe(placed)
      expect(readFileSync(join(site, 'index.html'), 'utf8').includes(TAG)).toBe(placed)
      expect(readFileSync(join(site, '.well-known/orivon.json'), 'utf8').includes('orivon-worklet/run.js')).toBe(placed)
      expect(ran.out.join('\n').includes(words.workletPlaced(1))).toBe(placed)
    }
  })
})

describe('a page under start', () => {
  const plain = { change: (text: string) => ({ text, files: [], findings: [] }) }

  it('is given the tag and the two scripts while the source asks for them, and nothing of it else', () => {
    let detected = found()
    const hook = workletHook(plain, () => detected, workletShim())
    expect(hook.change(PAGE, 'index.html')).toEqual({ text: PAGE, files: [], findings: [] })
    detected = found(PLACE)
    const changed = hook.change(PAGE, 'index.html')
    expect(changed.text).toBe(letWorkletsLoad(PAGE, 'index.html').text)
    expect(changed.files).toEqual(Object.entries(SCRIPTS).map(([path, text]) => ({ path, text })))
  })

  it('is left alone with a shim that has none, which is said', () => {
    const shim = bootShim()
    expect(workletHook(plain, () => found(PLACE), shim).change(PAGE, 'index.html')).toEqual({ text: PAGE, files: [], findings: [warning('src/synth.ts:12', words.workletShimNone(shim))] })
  })
})
