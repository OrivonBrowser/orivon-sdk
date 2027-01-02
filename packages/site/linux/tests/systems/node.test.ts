// A Node.js site's run: judged by the page of its server, which is seen apart from the tab's own pictures.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { onWhite } from '../orivon/lib/shown.mjs'
import { decodePng, encodePng } from '../run/lib/png.mjs'
import { checkSteps } from '../run/lib/steps.mjs'
import { PLUGIN } from './node.mjs'
import { builtAt, SITES } from './sites.mjs'
import { seenIn, wrongWith } from './verdict.mjs'

let out: string
beforeEach(() => { out = mkdtempSync(join(tmpdir(), 'orivon-node-sites-')) })
afterEach(() => { rmSync(out, { recursive: true, force: true }) })

const node = SITES.filter((site) => site.node === true)
/** Black words on nothing, as a page that gives itself no background is pictured. */
function words (): Buffer {
  const data = new Uint8Array(40 * 20 * 4)
  for (let i = 0; i < 60; i++) data[(200 + i) * 4 + 3] = 255
  return encodePng({ width: 40, height: 20, data })
}
const result = (more: Record<string, unknown> = {}): void => { writeFileSync(join(out, 'result.json'), JSON.stringify({ error: null, after: [], exit: null, questions: [], errors: [], ...more })) }

test('the steps are ones a run takes', () => {
  expect(node.map((site) => site.name)).toEqual(['node', 'express-sh'])
  for (const site of node) checkSteps(site.steps)
})

test('a page without a background is pictured on white', () => {
  const { data } = decodePng(onWhite(words()))
  expect([...data.subarray(0, 4)]).toEqual([255, 255, 255, 255])
  expect([...data.subarray(800, 804)]).toEqual([0, 0, 0, 255])
})

test('a server passes by its own page, with its answer and the memory beside', () => {
  result({ answers: { answer: 'sh says 42' }, tabMemoryMb: 431 })
  expect(wrongWith(node[1], out)).toEqual(['the page of its server was not drawn'])
  writeFileSync(join(out, 'answer.png'), onWhite(words()))
  expect(wrongWith(node[1], out)).toEqual([])
  expect(seenIn(out)).toBe('"sh says 42", tab 431 MB')
  result({ error: 'no page of a server in the tab said "x" within 240 s' })
  expect(wrongWith(node[1], out)).toHaveLength(1)
  expect(seenIn(out)).toBe('')
})

test('a site is found in the folder its build wrote, never in the project\'s own dist/', () => {
  mkdirSync(join(out, 'dist'))
  expect(builtAt(out)).toBeUndefined()
  mkdirSync(join(out, 'dist-orivon/.well-known'), { recursive: true })
  writeFileSync(join(out, 'dist-orivon/.well-known/orivon.json'), '{}')
  expect(builtAt(out)).toBe(join(out, 'dist-orivon'))
})

test('the plugin has one address and one SHA-256', () => {
  expect(PLUGIN.address).toMatch(/^https:\/\/github\.com\/OrivonBrowser\/orivon-node-wasm\/releases\/download\/.*\.tgz$/)
  expect(PLUGIN.sha256).toMatch(/^[0-9a-f]{64}$/)
})
