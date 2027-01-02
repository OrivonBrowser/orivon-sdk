// What a site's run shows: its window drawn, its input answered, no console error, and for vkcube the WebGPU question
// answered and a picture that moves. Pictures are judged only as far as that; a person looks at them for the rest.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng } from '../run/lib/png.mjs'

/** A window is drawn where this share of a picture is not its most common colour: a shell's prompt is this little. */
const DRAWN = 0.0002
/** Pixels that differ between two pictures before they count as two. */
const CHANGED = 200

const picture = (folder, name) => {
  const file = join(folder, `${name}.png`)
  return existsSync(file) ? decodePng(readFileSync(file)) : undefined
}

export function shareDrawn ({ data }) {
  const counts = new Map()
  for (let i = 0; i < data.length; i += 4) {
    const colour = data[i] << 16 | data[i + 1] << 8 | data[i + 2]
    counts.set(colour, (counts.get(colour) ?? 0) + 1)
  }
  let most = 0
  for (const count of counts.values()) most = Math.max(most, count)
  return 1 - most / (data.length / 4)
}

export function differing (a, b) {
  if (a.width !== b.width || a.height !== b.height) return a.width * a.height
  let count = 0
  for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) count++
  return count
}

/** @returns {Record<string, number>} how long each thing the run waited for took to be drawn, in milliseconds */
export function tookIn (folder) {
  const file = join(folder, 'result.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).took ?? {} : {}
}

/** @returns {string} what a server in the tab answered with, and the memory of the tab, where the run has them */
export function seenIn (folder) {
  const file = join(folder, 'result.json')
  const { answers = {}, tabMemoryMb } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  return [...Object.values(answers).map((text) => JSON.stringify(text)), ...(Number.isFinite(tabMemoryMb) ? [`tab ${tabMemoryMb} MB`] : [])].join(', ')
}

/** @returns {string[]} what is wrong with the run of `site` kept in `folder`; nothing where it passes */
export function wrongWith (site, folder) {
  const file = join(folder, 'result.json')
  if (!existsSync(file)) return ['the run wrote no result']
  const result = JSON.parse(readFileSync(file, 'utf8'))
  const wrong = []
  if (result.error !== null) wrong.push(result.error)
  // A Node.js project has no window: its server's own page is what there is to see.
  const [drawn, answered] = (site.node === true ? ['answer'] : ['drawn', 'answered']).map((name) => picture(folder, name))
  if ([drawn, answered].every((one) => one === undefined || shareDrawn(one) < DRAWN)) wrong.push(site.node === true ? 'the page of its server was not drawn' : 'no window was drawn')
  // The page's own box of what a program printed as it ended is no window.
  if (result.after.includes('drawn')) wrong.push(`the program had ended before its window was looked at (exit ${result.exit?.code ?? result.exit?.signal})`)
  const changed = drawn === undefined || answered === undefined ? 0 : differing(drawn, answered)
  if (site.answer === 'picture' && changed < CHANGED) wrong.push('the picture did not answer the pointer')
  if (site.answer === 'exit' && result.exit?.code !== site.exit) wrong.push(`the program did not end with ${site.exit}, as typing "exit ${site.exit}" ends it`)
  if (site.moving === true && changed < CHANGED) wrong.push('the picture did not move')
  if (site.webgpu === true && !result.questions.some((one) => one.answer === 'allow' && /webgpu|graphics/i.test(one.question))) wrong.push('WebGPU was not asked for')
  if (result.errors.length > 0) wrong.push(`${result.errors.length} console error(s), the first: ${result.errors[0].slice(0, 300)}`)
  return wrong
}
