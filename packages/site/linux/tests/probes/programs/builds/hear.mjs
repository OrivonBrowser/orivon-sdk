// hear.mjs <list.json>: programs as sites in tabs of Orivon, one browser each, with what the page sends to its speakers
// read beside them. The list is that of tests/orivon/open.mjs --many, and a step {"type":"hear","name":n,"ms":4000} prints
// "heard <n> peak <0..1> crossings <per second>". Pictures and output.txt go to the run's "out".
// Run it with `bash ../../run-one.sh programs/builds/hear.mjs <list.json>`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { answering, settledTab, sizeView, startBrowser, tools } from '../../../orivon/lib/browser.mjs'
import { headless } from '../../../orivon/lib/headless.mjs'
import { listen } from '../../../orivon/lib/said.mjs'
import { asksAtInstall, freePort, makeSite, preview } from '../../../orivon/lib/site.mjs'
import { orivonSteps } from '../../../orivon/lib/steps.mjs'

await headless(import.meta.url)

// Every connection to a context's destination is also given to an analyser.
function tap () {
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to === this.context.destination) { window.tapped = this.context.createAnalyser(); window.tapped.fftSize = 2048; connect.call(this, window.tapped) }
    return connect.call(this, to, ...rest)
  }
}

async function listenFor (ms) {
  let peak = 0; let crossings = 0; let seconds = 0
  for (const until = Date.now() + ms; Date.now() < until;) {
    const node = window.tapped
    if (node !== undefined) {
      const s = new Float32Array(node.fftSize)
      node.getFloatTimeDomainData(s)
      for (let i = 1; i < s.length; i++) { peak = Math.max(peak, Math.abs(s[i])); if ((s[i - 1] < 0) !== (s[i] < 0)) crossings++ }
      seconds += s.length / node.context.sampleRate
    }
    await new Promise((done) => setTimeout(done, 50))
  }
  return { peak: Number(peak.toFixed(3)), crossings: Math.round(crossings / (seconds || 1)), tapped: window.tapped !== undefined }
}

const kit = await tools()
for (const entry of JSON.parse(readFileSync(process.argv[2], 'utf8'))) {
  const [width, height] = String(entry.size ?? '800x600').split('x').map(Number)
  const out = resolve(entry.out)
  const run = { ...entry, program: entry.program && resolve(entry.program), project: entry.project && resolve(entry.project), files: entry.files && resolve(entry.files), args: entry.args ?? [], env: entry.env ?? {}, width, height, out, flag: [] }
  const result = { exit: null, error: null, console: [], copied: [], shots: [], after: [], frames: [], questions: [], errors: [], workers: {} }
  mkdirSync(out, { recursive: true })
  const on = await startBrowser(kit, {})
  let site; let said; let stop
  try {
    await on.app.context().addInitScript(tap)
    const project = run.project ?? join(out, '.site')
    if (run.project === undefined) await makeSite(run, project)
    const asks = asksAtInstall(project)
    site = await preview(project, await freePort())
    const origin = new URL(site.url).origin
    said = listen(on, origin, result, { take: () => false, add () {}, write () {} })
    stop = answering(kit, on, 'allow', result.questions)
    await on.chrome.click('#address')
    await on.chrome.fill('#address', site.url)
    await on.chrome.press('#address', 'Enter')
    if (asks) await kit.waitFor(() => result.questions.length > 0, 20_000)
    const holds = { page: await settledTab(kit, on, origin) }
    await sizeView(kit, on, holds.page, width, height)
    for (const step of entry.steps) {
      if (step.type === 'hear') console.log(entry.name, 'heard', step.name, JSON.stringify(await holds.page.evaluate(listenFor, step.ms ?? 4000)))
      else await orivonSteps({ kit, on, tab: holds, origin, run, steps: [step], result, said })
    }
  } catch (error) {
    console.log(entry.name, 'error', String(error.message ?? error).split('\n')[0])
  }
  console.log(entry.name, 'exit', said?.exit ?? 'running', 'errors', result.errors.length)
  writeFileSync(join(out, 'output.txt'), said?.output ?? '')
  await stop?.(); said?.stop(); site?.close()
  await on.close()
}
