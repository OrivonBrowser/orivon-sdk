// What the package stands on in a tab of the browser, asked by a small page of its own: Workers and shared memory, the
// graphics of a Worker, the clipboard, the file pickers, the microphone and sound.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { popoverShown } from '../support/smoke-helpers.mjs'
import { stubNativeDialogs } from '../support/question-support.js'
import { answerPrompt, browser, closeElectronApp, delay, ISOLATING, open, serve, waitFor, type Browser, type Served } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const PAGE = `<!doctype html><meta charset="utf-8"><title>platform</title><body style="margin:0;height:100vh">
<script type="module">
window.results = {}
const worker = new Worker('/worker.js', { type: 'module' })
window.inWorker = new Promise((resolve) => { worker.onmessage = (event) => resolve(event.data) })
const heard = async (name, work) => { try { window.results[name] = await work() } catch (error) { window.results[name] = 'refused: ' + error.name } }
window.act = undefined
addEventListener('click', () => { const act = window.act; window.act = undefined; if (act) act() })
window.copyOut = () => heard('copy', async () => { await navigator.clipboard.writeText('from the page'); return 'written' })
window.readIn = () => heard('read', async () => await navigator.clipboard.readText())
window.save = () => heard('save', async () => (await showSaveFilePicker({ suggestedName: 'a.txt' })).name)
window.mic = () => heard('mic', async () => { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); const n = s.getAudioTracks().length; s.getTracks().forEach((t) => t.stop()); return n })
window.sound = () => heard('sound', async () => { window.context ??= new AudioContext(); await window.context.resume(); return window.context.state })
</script>`
const WORKER = `
const shared = new Int32Array(new SharedArrayBuffer(8))
const facts = { isolated: crossOriginIsolated, wait: Atomics.wait(shared, 0, 0, 1), waitAsync: typeof Atomics.waitAsync }
const gl = new OffscreenCanvas(8, 8).getContext('webgl2')
facts.webgl2 = gl !== null
facts.gpu = 'gpu' in navigator ? (await navigator.gpu.requestAdapter()) === null ? 'no adapter' : 'adapter' : 'absent'
postMessage(facts)
`

describe('a page of a site', () => {
  let on: Browser
  let page: Page
  let site: Served
  const result = async (name: string, ms = 2000): Promise<unknown> => {
    await delay(ms)
    return await page.evaluate((key) => (window as unknown as { results: Record<string, unknown> }).results[key] ?? 'pending', name)
  }
  const press = async (act: string): Promise<void> => {
    await page.evaluate((name) => { const w = window as unknown as Record<string, unknown>; w['act'] = w[name] }, act)
    await page.mouse.click(100, 100)
  }
  beforeAll(async () => {
    site = await serve(undefined, { '/index.html': PAGE, '/worker.js': WORKER }, ISOLATING)
    on = await browser(['--use-fake-device-for-media-stream'])
    page = await open(on, site.url)
  }, 120_000)
  afterAll(async () => { site?.server.close(); if (on !== undefined) await closeElectronApp(on.app) })

  it('gives its Worker shared memory, waits and WebGL2; WebGPU is whatever the machine has', async () => {
    const facts = await page.evaluate(async () => await (window as unknown as { inWorker: Promise<Record<string, unknown>> }).inWorker)
    console.log('in a Worker:', JSON.stringify(facts))
    expect(facts).toMatchObject({ isolated: true, wait: 'timed-out', waitAsync: 'function', webgl2: true })
  }, 60_000)

  it('writes the clipboard after a press and reads it only when the person allows', async () => {
    await on.app.evaluate(({ clipboard }) => { clipboard.writeText('from outside') })
    await press('copyOut')
    expect(await result('copy')).toBe('written')
    expect(await on.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('from the page')
    await press('readIn')
    console.log('clipboard question:', await answerPrompt(on, 'Block'))
    expect(await result('read')).toMatch(/^refused/)
  }, 60_000)

  it('has the save picker, which opens the system dialog after a press', async () => {
    expect(await page.evaluate(() => [typeof (window as unknown as Record<string, unknown>)['showOpenFilePicker'], typeof (window as unknown as Record<string, unknown>)['showSaveFilePicker']])).toEqual(['function', 'function'])
    await press('save')
    // The dialog is the system's own and nothing answers it here: not being refused at once is what says it opened.
    expect(await result('save')).toBe('pending')
  }, 60_000)

  it('sounds after a press', async () => {
    await press('sound')
    expect(await result('sound')).toBe('running')
  }, 60_000)

  it('is asked about by name before it hears the microphone', async () => {
    await press('mic')
    console.log('microphone question:', await answerPrompt(on, 'Allow'))
    expect(await result('mic')).toBe(1)
  }, 60_000)
})

// The pickers a program's file dialogs open (the session bus's portal): orivon.fs.userSelected, in a site that has "fs"
// and nothing more, as the site's manifest declares it. The system's dialog is answered here by the test.
describe('a site with files of its own', () => {
  it('is given the file the person picks', async () => {
    const scratch = join(process.cwd(), 'qa-artifacts/scratch')
    mkdirSync(scratch, { recursive: true })
    const picked = join(mkdtempSync(join(scratch, 'pick-')), 'notes.txt')
    writeFileSync(picked, 'picked by the person')
    const manifest = { orivonApiVersion: 0, id: 'test.orivon.picker', name: 'picker', version: '1.0.0', entry: 'index.html', capabilities: { fs: {} } }
    const site = await serve(undefined, {
      '/index.html': `<!doctype html><meta charset="utf-8"><title>picker</title><link rel="orivon-manifest" href="/.well-known/orivon.json"><body style="margin:0;height:100vh"><script src="/pick.js"></script>`,
      '/pick.js': `addEventListener('click', async () => { try { const [file] = await window.orivon.fs.userSelected({ multiple: false }); window.got = file.name } catch (error) { window.got = 'refused: ' + (error.code ?? error.name) + ' ' + error.message } })`,
      '/.well-known/orivon.json': JSON.stringify(manifest)
    }, ISOLATING)
    const on = await browser()
    try {
      const page = await open(on, site.url)
      await stubNativeDialogs(on.app, { open: [picked] })
      await page.mouse.click(50, 50)
      const got = async (): Promise<unknown> => await page.evaluate(() => (window as unknown as { got?: string }).got)
      await waitFor(async () => await got() !== undefined, 10_000)
      expect(await got()).toBe('notes.txt')
    } finally {
      site.server.close()
      await closeElectronApp(on.app)
      rmSync(dirname(picked), { recursive: true, force: true })
    }
  }, 120_000)
})
