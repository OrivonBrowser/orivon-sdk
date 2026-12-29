// tab.mjs <deqp-vk built for wasm> <cases file> <out folder> [seconds]: the cases in a tab, through tests/run.
// `--data <CTS data/vulkan folder>` gives the shaders some groups read. The program's text goes to output.txt.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { open } from '../../run/open.mjs'

const at = process.argv.indexOf('--data')
const data = at < 0 ? undefined : process.argv.splice(at, 2)[1]
const [program, cases, out, seconds = '1800'] = process.argv.slice(2)
if (out === undefined) throw new Error('tab.mjs <deqp-vk> <cases file> <out folder> [seconds] [--data <folder>]')
const files = join(resolve(out), 'files')
rmSync(files, { recursive: true, force: true })
mkdirSync(files, { recursive: true })
cpSync(cases, join(files, 'cases.txt'))
if (data !== undefined) cpSync(join(data, 'draw'), join(files, 'vulkan/draw'), { recursive: true })
const limit = Number(seconds)
const args = [`--deqp-caselist-file=/orivon/app/cases.txt`, '--deqp-log-filename=/tmp/results.qpa', '--deqp-log-images=disable', '--deqp-log-shader-sources=disable']
const keep = async ({ page }) => { await page.waitForFunction(() => globalThis.harness.said.exit !== null, undefined, { timeout: limit * 1000, polling: 1000 }) }
const result = await open({ program: resolve(program), args, files, steps: [], out: resolve(out), width: 800, height: 600, env: {}, limit: limit + 60 }, { keep })
const totals = result.output.split('\n').filter((line) => /^\s*(Passed|Failed|Not supported|Warnings|Waived):/.test(line))
console.log(basename(cases), JSON.stringify({ exit: result.exit, error: result.error }), totals.join(' | ').replace(/\s+/g, ' '))
