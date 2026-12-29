// run.mjs <out folder>: the kept older programs in the page of today. Each is told it gets nothing, so that a toolkit
// draws by the processor, and the console says why in one line. SHIM names a checkout of orivon-shim.
import { open } from '../run/open.mjs'
import { unpacked } from './kept.mjs'

const out = process.argv[2] ?? 'build/versions'
const CASES = [
  ['opens', 'initialize 0 error 0x3001', 'its OpenGL library does not match'],
  ['devices', 'instance 0 devices 0', 'its Vulkan library does not match']
]
let failed = 0
for (const [name, told, why] of CASES) {
  const result = await open({ program: unpacked(name, out), args: [], env: {}, width: 400, height: 300, out: `${out}/${name}`, limit: 90, steps: [{ type: 'ended', limit: 60000 }], script: undefined })
  const lines = result.console.filter((line) => line.startsWith('warning: orivon-gpu: the program is older than the page') && line.includes(why))
  const passed = result.error === null && result.output.includes(told) && lines.length === 1
  if (!passed) failed++
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify({ error: result.error, output: result.output.trim(), lines: lines.length })}`)
}
process.exit(failed === 0 ? 0 : 1)
