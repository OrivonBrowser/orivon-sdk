// tint.mjs <naga.wasm> <file.spv | folder>...: each module translated as the display Worker does it, and the WGSL given to
// the browser's own checker (Tint, in headless Chromium). One line a module: `ok f`, `not ok f refused: ...` (by the
// translator) or `not ok f tint: ...`. --wgsl prints what was written.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { launch, serve } from '../../../run/lib/browser.mjs'

const args = process.argv.slice(2)
const show = args.includes('--wgsl')
const [wasm, ...inputs] = args.filter((each) => each !== '--wgsl')
const files = inputs.flatMap((each) => statSync(each).isDirectory()
  ? readdirSync(each, { recursive: true }).filter((name) => String(name).endsWith('.spv')).map((name) => join(each, String(name))).sort()
  : [each])

const { instance } = await WebAssembly.instantiate(readFileSync(wasm), {})
const x = instance.exports
function translate (bytes) {
  const words = new Uint32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
  const give = (list) => { const at = x.vk_alloc(Math.max(list.length, 1) * 4); new Uint32Array(x.memory.buffer, at, list.length).set(list); return at }
  // A place for the further elements of any array of descriptors, as a pipeline layout gives one.
  const bases = [0, 1, 2, 3].flatMap((set) => Array.from({ length: 16 }, (_, at) => [set, at, 64 + at * 64])).flat()
  const code = give(words); const spec = give([]); const extra = give([bases.length / 3, ...bases, 0])
  const out = x.vk_translate(code, words.length, spec, 0, extra, bases.length + 2, 0)
  const length = new DataView(x.memory.buffer).getUint32(out, true)
  return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, out + 4, length).slice()))
}

const translated = files.map((file) => {
  try { return { file, ...translate(readFileSync(file)) } } catch (e) { return { file, ok: false, error: `the translator broke off: ${e.message}` } }
})
const server = await serve(new Map([['index.html', { type: 'text/html', body: '<p>' }]]))
const browser = await launch()
const page = await (await browser.newContext()).newPage()
await page.goto(server.url)
const verdicts = await page.evaluate(async (list) => {
  const adapter = await navigator.gpu.requestAdapter()
  const limits = {}
  for (const key in adapter.limits) limits[key] = adapter.limits[key]
  const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features], requiredLimits: limits })
  const out = []
  for (const wgsl of list) {
    if (wgsl === null) { out.push(''); continue }
    device.pushErrorScope('validation')
    const info = await device.createShaderModule({ code: wgsl }).getCompilationInfo()
    const error = await device.popErrorScope()
    out.push(info.messages.filter((m) => m.type === 'error').map((m) => `${m.lineNum}:${m.linePos} ${m.message}`)[0] ?? error?.message ?? '')
  }
  return out
}, translated.map((each) => (each.ok ? each.wgsl : null)))
await browser.close(); server.close()

let good = 0
translated.forEach((each, i) => {
  const said = !each.ok ? `refused: ${each.error}` : verdicts[i] === '' ? '' : `tint: ${verdicts[i]}`
  if (said === '') { good++; console.log(`ok ${each.file}`) } else console.log(`not ok ${each.file} ${said.replace(/\s+/g, ' ').slice(0, 300)}`)
  if (show && each.ok) console.log(each.wgsl)
})
console.error(`# ${good} ok, ${translated.length - good} not ok`)
