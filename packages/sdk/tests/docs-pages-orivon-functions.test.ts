// docs/build/orivon-functions.mdx held to the SDK: the six functions are members of the `Orivon` type the SDK builds against,
// each block of code type-checks against it, the record and address shapes are interfaces, and the codes the page names are standards.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, vi } from 'vitest'
import type { Fence } from '../../../scripts/docs-page-extract.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { brokenLinks, interfaceMembers, lineOf, officialCodes, orivonSdkExports, orivonSdkFile, schemaIssues, snippetIssues } from './docs-pages-checks.ts'
import { at, detected, fails, holds, pageOf, plainSite, projectOf, rowAt, writeFolder } from './docs-pages-support.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('orivon-functions')
const CALLS: Readonly<Record<string, string>> = {
  fetch: "orivon.fetch('docs.orivonstack.eth')",
  resolve: "orivon.resolve('freetube.orivonstack.eth')",
  askCrypto: 'orivon.askCrypto()',
  askAddress: "orivon.askAddress(['ETH_0_1'])",
  askAddresses: "orivon.askAddresses(['ETH_0_1'])",
  getStandards: 'orivon.getStandards()'
}
const contract = (file: string): string => readFileSync(join(REPO_ROOT, 'packages/contracts/src', file), 'utf8')
const tableOf = (header: string) => {
  const found = page.tables.find((table) => table.header[0] === header)
  if (found === undefined) throw new Error(`orivon-functions.mdx has no table headed ${header}`)
  return found
}
const place = tableOf('Function')
const codes = (cell: string | undefined): string[] => [...(cell ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1] as string)
/** The TypeScript blocks of each section, in the page's order: a section's blocks are read together, as a reader pastes them. */
const bySection = new Map<string, Fence[]>()
for (const fence of page.fences.filter((candidate) => candidate.lang === 'ts')) bySection.set(fence.headingId ?? '', [...(bySection.get(fence.headingId ?? '') ?? []), fence])
const sectionCode = (blocks: readonly Fence[]): string => blocks.map((block) => block.body.replace(/^import .*\n+/gm, '')).join('\n\n')

describe('the six functions', () => {
  const table = place

  holds(`${at(table)} are the six the page names, each linked to its own section`, async () => {
    const anchors = new Set(page.headings.map((heading) => heading.id))
    expect(table.rows.map((row) => /^\[`orivon\.(\w+)\(/.exec(row[0] ?? '')?.[1])).toEqual(Object.keys(CALLS))
    expect(table.rows.map((row) => /\]\(#(\w+)\)/.exec(row[0] ?? '')?.[1]).filter((id) => !anchors.has(id ?? ''))).toEqual([])
  })

  for (const [index, name] of Object.keys(CALLS).entries()) {
    holds(`${rowAt(table, index)} orivon.${name} is a member of the Orivon type, and answers a promise`, async () => {
      expect(await snippetIssues(`const answer: Promise<unknown> = ${CALLS[name] as string}`)).toEqual([])
    })
  }

  // The examples import `orivon` from orivon-sdk, whose types make it `Orivon`: the global, which is `undefined` in any other browser, is not read.
  const intro = lineOf('orivon-functions', /^Import `orivon` from orivon-sdk/)
  holds(`${at(table)} orivon-sdk brings the types: every example that calls orivon starts by importing it from orivon-sdk, and with that import the examples of the page type-check as written`, async () => {
    const callers = [...bySection.values()].filter((blocks) => blocks.some((block) => /\borivon\./.test(block.body)))
    expect(callers.map((blocks) => blocks[0]?.headingId)).toEqual(Object.keys(CALLS).map((name) => name.toLowerCase()))
    for (const blocks of callers) expect(blocks[0]?.body, String(blocks[0]?.headingId)).toMatch(/^import \{ orivon \} from 'orivon-sdk'$/m)
    const imports = new Set<string>()
    const bodies = [...bySection.values()].map((blocks) => `{\n${blocks.map((block) => block.body.replace(/^import .*\n+/gm, (line) => (imports.add(line.trim()), ''))).join('\n\n')}\n}`)
    expect(await snippetIssues([...imports, ...bodies].join('\n'), { imported: true })).toEqual([])
  })

  holds(`${intro} outside Orivon each of the six functions rejects, and its message names isOrivon()`, async () => {
    const { orivon } = await orivonSdkExports() as { orivon: Record<string, () => Promise<unknown>> }
    for (const name of Object.keys(CALLS)) await expect((orivon[name] as () => Promise<unknown>)(), name).rejects.toThrow(/isOrivon\(\)/)
  })

  holds(`${intro} the browser gives every page window.orivon, and the import is that object: a page with no build step and one with a build read the same orivon`, () => {
    const entry = pathToFileURL(orivonSdkFile('.')).href
    const code = `globalThis.window = globalThis; globalThis.orivon = { version: 0 }; const { orivon } = await import(${JSON.stringify(entry)}); console.log(orivon === window.orivon)`
    const ran = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' })
    expect(ran.stdout.trim(), ran.stderr).toBe('true')
  })
})

describe('the blocks of code', () => {
  for (const [id, blocks] of bySection) {
    holds(`${at(blocks[0] ?? place)} the code of the section ${id} type-checks against the Orivon type`, async () => {
      expect(await snippetIssues(sectionCode(blocks))).toEqual([])
    })
  }
})

describe('orivon.fetch', () => {
  const first = page.fences.find((fence) => fence.headingId === 'fetch')
  const types = contract('fetch.ts')

  holds(`${at(first ?? place)} orivon-sdk adds the fetch permission when it sees the call`, async () => {
    const found = await detected(plainSite(first?.body ?? '', 'main.ts'))
    expect(found.capabilities).toHaveProperty('fetch')
  })

  holds(`${at(first ?? place)} the answer is a standard Response with one property added, \`checked\`, a boolean`, () => {
    expect(types).toMatch(/export interface OrivonFetchResponse extends Response\b/)
    expect(interfaceMembers('OrivonFetchResponse').get('checked')).toBe('boolean')
  })

  holds(`${at(first ?? place)} the method is GET or HEAD, and no other`, () => {
    expect(interfaceMembers('OrivonFetchInit').get('method')).toBe("'GET' | 'HEAD'")
  })

  holds(`${at(first ?? place)} an address nothing can open rejects with the code \`unavailable\``, () => {
    expect(contract('errors.ts')).toMatch(/\| 'unavailable'/)
  })
})

describe('orivon.resolve', () => {
  const fields = page.tables.find((table) => table.header[0] === 'Field')
  const wanted = codes(fields?.rows[0]?.[1])

  holds(`${at(fields ?? place)} a record has the three fields type, value and proven`, () => {
    expect([...interfaceMembers('ResolvedRecord').keys()]).toEqual(['type', 'value', 'proven'])
    expect(interfaceMembers('ResolvedRecord').get('proven')).toBe('boolean')
    expect(interfaceMembers('ResolvedRecord').get('value')).toBe('string')
  })

  fails(`${rowAt(fields ?? place, 0)} the type is one of ${wanted.join(', ')}`, () => {
    const union = [...(interfaceMembers('ResolvedRecord').get('type') ?? '').matchAll(/'(\w+)'/g)].map((match) => match[1])
    expect(union.sort()).toEqual([...wanted].sort())
  })
})

describe('orivon.askCrypto, orivon.askAddress and orivon.askAddresses', () => {
  const standards = page.tables.find((table) => table.header[0] === 'Crypto standard')

  holds(`${at(standards ?? place)} the crypto standards the table lists are standards that come with Orivon`, () => {
    const official = officialCodes()
    const listed = standards?.rows.map((row) => codes(row[0])[0] ?? '') ?? []
    expect(listed).toEqual(['BTC_0_1', 'ETH_0_1', 'NOSTR_0_1'])
    expect(listed.filter((code) => !official.has(code))).toEqual([])
  })

  holds(`${at(page.fences.find((fence) => fence.headingId === 'askaddress') ?? place)} an address is shared as { standard, address }`, () => {
    expect([...interfaceMembers('SharedAddress').keys()]).toEqual(['standard', 'address'])
  })
})

describe('orivon.getStandards', () => {
  const block = page.fences.find((fence) => fence.headingId === 'getstandards')
  const integrations = page.fences.find((fence) => fence.lang === 'json')

  holds(`${at(block ?? place)} a standard code is NAME_MAJOR_MINOR, and the ones the page names are standards that come with Orivon`, () => {
    const named = [...new Set(page.fences.flatMap((fence) => [...fence.body.matchAll(/'([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_\d+_\d+)'/g)].map((match) => match[1] as string)))]
    const official = officialCodes()
    expect(named.length).toBeGreaterThan(4)
    expect(named.filter((code) => !official.has(code))).toEqual([])
  })

  holds(`${at(integrations ?? place)} the integrations permission is the capability the manifest schema accepts`, () => {
    expect(schemaIssues({ capabilities: { integrations: { list: true } } })).toEqual([])
  })

  holds(`${at(integrations ?? place)} the orivon.json block loads, and composes a manifest the manifest schema accepts`, () => {
    const dir = writeFolder({ 'orivon.json': integrations?.body ?? '', 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n' })
    expect(loadProject(dir).findings.filter((finding) => finding.level === 'problem')).toEqual([])
    const composed = composeManifest(projectOf(dir), { uses: [], rows: [], capabilities: {}, warnings: [] })
    expect(composed.problems.filter((finding) => finding.level === 'problem')).toEqual([])
    expect(schemaIssues(composed.manifest as unknown as Record<string, unknown>)).toEqual([])
  })
})

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})
