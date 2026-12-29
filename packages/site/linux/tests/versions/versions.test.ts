// A library and a page that do not match say so: the decoder at the program's first word, the plugin before that.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bare, stale } from '../../gpu/protocol.mjs'
import { mismatch } from '../../serve/linked.js'
import plugin from '../../site.js'
import { createGpuServer } from '../../src/display/gl/server.ts'
import { hello, refusal, type Api } from '../../src/display/hello.ts'
import { PROTOCOL } from '../../src/display/protocol.ts'
import type { ToHost } from '../../src/seams.ts'
import { kept } from './kept.mjs'

/** What a server answers a program whose first message is `words`. */
function answered (words: string): { sent: ToHost[], lines: string[] } {
  const sent: ToHost[] = [], lines: string[] = []
  const server = createGpuServer(message => { sent.push(message) }, { set: () => {} }, {}, { log: line => { lines.push(line) } })
  server.receive({ type: 'open', connection: 1, pid: 1 })
  server.receive({ type: 'data', connection: 1, bytes: new TextEncoder().encode(words), files: [{ file: 7, kind: 'memory', size: 16, views: [] }] })
  return { sent, lines }
}

const word = (api: Api, made: number, sum: string): string => `orivon-protocol-${api}:${made}.${sum}`

describe('the versions', () => {
  it('are those of the libraries as they are (else: node gpu/protocol.mjs)', () => {
    expect(stale()).toEqual([])
  })

  it('do not change with a comment or the layout', () => {
    expect(bare('a /* b */ = "// not";  // c\n\n d')).toBe(bare('a = "// not"; d'))
    expect(bare('x = 1')).not.toBe(bare('x = 2'))
  })
})

describe.each(['gl', 'vk'] as const)('the decoder, told "%s"', (api) => {
  const { made } = PROTOCOL[api]

  it('refuses a program from before there were versions, with one line', () => {
    const { sent, lines } = answered(`${api}\n`)
    expect(sent).toContainEqual({ type: 'close', connection: 1 })
    expect(sent).toContainEqual({ type: 'release', file: 7 })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('the program is older than the page')
  })

  it('says which of the two is older', () => {
    expect(refusal(api, word(api, made - 1, '00000000'))).toContain('the program is older than the page')
    expect(refusal(api, word(api, made + 1, '00000000'))).toContain('the page is older than the program')
  })

  it('takes its own', () => {
    expect(refusal(api, hello(api).trim().split(' ')[1])).toBeUndefined()
  })
})

describe('the site', () => {
  it.each([['opens', 'gl'], ['devices', 'vk']] as const)('stops at the kept older program %s with the sentence of the page', (name, api) => {
    expect(mismatch(kept(name))).toBe(refusal(api, undefined))
  })

  it('builds no site with one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'versions-'))
    try {
      writeFileSync(join(dir, 'app.wasm'), kept('opens') as Uint8Array)
      const built = await plugin.setup({ dir, options: { program: 'app.wasm' }, address: '/orivon-linux/', limits: {} }).build!()
      expect(built.findings).toEqual([{ level: 'problem', file: 'app.wasm', what: refusal('gl', undefined) }])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('reads the word a program holds', () => {
    const holds = (text: string): string | undefined => mismatch(Buffer.from(`\0asm...${text}\0`)) as string | undefined
    for (const api of ['gl', 'vk'] as const) {
      expect(holds(hello(api))).toBeUndefined()
      const newer = word(api, PROTOCOL[api].made + 1, '00000000')
      expect(holds(newer)).toBe(refusal(api, newer))
    }
    expect(holds('a program with no graphics')).toBeUndefined()
  })
})
