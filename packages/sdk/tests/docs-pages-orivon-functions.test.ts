// docs/build/orivon-functions.mdx held to the SDK: the six functions are members of the `Orivon` type the SDK builds against,
// each block of code type-checks against it, the record and address shapes are interfaces, and the codes the page names are standards.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, vi } from 'vitest'
import type { Fence } from '../../../scripts/docs-page-extract.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { atPath, brokenLinks, interfaceMembers, lineOf, officialCodes, orivonSdkExports, orivonSdkFile, schemaIssues, snippetIssues } from './docs-pages-checks.ts'
import { at, detected, holds, pageOf, plainSite, projectOf, rowAt, writeFolder } from './docs-pages-support.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'

vi.setConfig({ testTimeout: 300_000 })

const page = await pageOf('orivon-functions')
/** `orivon-functions.mdx:<line>` of the line that matches `needle`. */
const where = (needle: RegExp): string => lineOf('orivon-functions', needle)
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
/** A contract's text with the comment marks taken out and the lines run together, so a sentence of a doc comment is found whole. */
const prose = (text: string): string => text.replace(/^\s*(?:\/\*\*|\*\/|\*)\s?/gm, '').replace(/\s+/g, ' ')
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

  const needs = where(/^- \*\*It needs the `fetch` permission/)
  holds(`${needs} orivon-sdk adds the fetch permission for a fetch() of an address on a scheme such as ipfs://, and for none of an http or https address, whose host it declares as a connection`, async () => {
    const scheme = await detected(plainSite("const response = await fetch('ipfs://bafybeigdyrzt/metadata.json')\ndocument.title = String(response.ok)\n"))
    expect(scheme.capabilities).toEqual({ fetch: {} })
    const web = await detected(plainSite("const response = await fetch('https://example.com/feed.xml')\ndocument.title = String(response.ok)\n"))
    expect(web.capabilities).toEqual(atPath('net.https.connect', ['example.com:443']))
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

  holds(`${rowAt(fields ?? place, 0)} the types the page names for example are types of a record, and a page ignores a type it does not know: the contract's set is not closed`, () => {
    const union = new Set([...(interfaceMembers('ResolvedRecord').get('type') ?? '').matchAll(/'(\w+)'/g)].map((match) => match[1]))
    expect(wanted.length).toBeGreaterThan(0)
    expect(wanted.filter((type) => !union.has(type))).toEqual([])
    expect(prose(contract('resolve.ts'))).toContain('a later version may add a type, so a page ignores a type it does not know')
  })

  const proven = where(/^\| `proven` \|/)
  holds(`${proven} proven is false when the browser took a server's word, as with ordinary DNS, an installed name resolver or a node that proves nothing, and one value for the whole answer, true only when every record was proven (the contract of ResolvedRecord)`, () => {
    const text = prose(contract('resolve.ts'))
    expect(text).toContain("True only when the browser proved the answer on the person's machine, as its light client does for a `.eth` name")
    expect(text).toContain("False when it took a server's word: ordinary DNS, a node that proves nothing, or an installed name resolver")
    expect(text).toContain('true only when every record of the answer was proven')
  })

  const rejects = where(/^A name with no records resolves to an empty array/)
  holds(`${rejects} a name with no records resolves to an empty array, a .eth name the node cannot look up rejects with unavailable, and text that is not one domain name rejects with invalid (the contract of orivon.resolve and the closed codes of errors.ts)`, () => {
    const text = prose(contract('resolve.ts'))
    expect(text).toContain('A name nobody has records for resolves `[]`')
    expect(text).toContain("`'invalid'`: `domain` is not a string, is empty or longer than 253 characters, or is not a domain name")
    expect(text).toContain("`'unavailable'`: nothing in this browser resolves names now (the person has the standard off, or the resolver could not answer)")
    expect(text).toContain('one domain name, at most 253 characters, with no scheme, path or port')
    for (const code of ['invalid', 'unavailable']) expect(contract('errors.ts')).toContain(`| '${code}'`)
  })

  holds(`${where(/^The first call asks the person\. If they decline, it rejects with the code `denied`/)} the first call asks the person; a person who declines makes it reject with denied, and a question left unanswered rejects with closed (the contract of orivon.resolve)`, () => {
    const text = prose(contract('resolve.ts'))
    expect(text).toContain('The first call from a site asks the person')
    expect(text).toContain("`'denied'`: the person answered Not now")
    expect(text).toContain("`'closed'`: the question ended with no answer")
    for (const code of ['denied', 'closed']) expect(contract('errors.ts')).toContain(`| '${code}'`)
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

  holds(`${where(/^Lists the standards the person's browser supports/)} the list follows the person's own switches: a code is listed while something in the browser provides it and the person has its standard on (the contract of orivon.getStandards)`, () => {
    expect(prose(contract('standards.ts'))).toContain('A code is listed while something in this browser provides it and the person has its standard on')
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

describe('what the contracts say of the reads and the questions', () => {
  const fetchText = prose(contract('fetch.ts'))
  const askText = prose(contract('ask.ts'))

  holds(`${where(/^You do not need to care whether the address is a `.eth` name/)} an address on a scheme an installed integration serves, such as ipfs://, bzz:// or web3://, is one orivon.fetch reads, and the schemes that exist are the integrations the person has (the contract of orivon.fetch)`, () => {
    expect(fetchText).toContain('an address on a scheme an installed integration serves, such as `ipfs://`, `bzz://` or `web3://`')
    expect(fetchText).toContain('which schemes exist is decided by the integrations the person has, never by a list here')
  })

  const NEVER = "What it never reaches: this computer and the person's local network, by any spelling or by any name that resolves there."
  const INVALID = "credentials in the address; a written `localhost` or an address literal that is not public; on a name the built-in engine decides, a port other than the scheme's default"

  holds(`${where(/^\| \[`orivon\.fetch\(url\)`\]\(#fetch\) \| Loads any public address the browser can open/)} and ${where(/^Loads any public address through the browser/)} fetch loads any public address: it never reaches this computer or the person's local network, by any spelling or by any name that resolves there (the contract of orivon.fetch)`, () => {
    expect(fetchText).toContain(NEVER)
  })

  holds(`${where(/except that, of the headers it sets, only `range` is sent/)} of the headers a page sets, the read takes one, range, written lowercase and holding a single byte range, and a request that sets another or writes it another way rejects invalid (the contract of OrivonFetchInit)`, () => {
    expect(interfaceMembers('OrivonFetchInit').get('headers')).toBe('{ readonly range?: string }')
    expect(fetchText).toContain('the one request header a page may choose: a single byte range in the form HTTP defines')
    expect(fetchText).toContain("A `Headers` object, a list of pairs, `Range` written with a capital, any other key, or a `range` that is not one such range rejects `'invalid'`")
  })

  holds(`${where(/^You do not need to care whether the address is a `.eth` name/)} an address loads when it is public and opens in the person's browser: one on this computer or the local network does not (the contract of orivon.fetch)`, () => {
    expect(fetchText).toContain(NEVER)
    expect(fetchText).toContain('a name that resolves to nothing or to an address inside')
  })

  holds(`${where(/^- \*\*It reads public addresses only\.\*\*/)} an address on this computer or the local network rejects invalid when it is written so (localhost, an address literal that is not public) and unavailable when a name or a redirect leads there; an address with a user name or password, and one on a name the built-in engine decides with a port other than the scheme's default, reject invalid (the contract of orivon.fetch)`, () => {
    expect(fetchText).toContain(INVALID)
    expect(fetchText).toContain('a name that resolves to nothing or to an address inside, and every refusal of the fences above')
  })

  holds(`${where(/^- \*\*It follows the person's settings\.\*\*/)} a name written with no scheme goes where a tab typing the same text would go, by the person's Name resolution priority: a name an integration answers is read through it (the contract of orivon.fetch)`, () => {
    expect(fetchText).toContain("A domain written without one is decided the way the address bar decides it, by the person's Name resolution priority")
    expect(fetchText).toContain('the read goes where a tab typing the same text would go, so a name an integration answers is read through it, and a name the built-in engine answers is read there')
  })

  holds(`${where(/^The answer is a standard `Response`, with one property added/)} checked is true only when every byte was checked against the content address the name or the scheme named, and false for a Web2 site, where nothing is named to check against (the contract of the answer)`, () => {
    expect(fetchText).toContain('True only when the bytes were checked against the content address the name or the scheme named')
    expect(fetchText).toContain('every byte the body delivers was checked before it was delivered')
    expect(fetchText).toContain('False for an integration\'s own scheme and for any Web2 site, which nothing names a content address for')
  })

  holds(`${where(/^Asks which crypto standards the person's browser has an integration switched on for/)} and ${where(/^\| \[`orivon\.askCrypto\(\)`\]\(#askcrypto\) \| Says which crypto standards the person's browser has an integration for/)} askCrypto answers the crypto standards the browser has an integration for, whichever account the person has connected and when none is: the list is the browser's, never an account's (the contract of orivon.askCrypto)`, () => {
    expect(askText).toContain('the codes of the cryptocurrencies this browser has an integration for')
    expect(askText).toContain("The list is the browser's, never an account's: it is the same whichever account the person has connected, and when none is.")
  })

  holds(`${where(/^It resolves `null` when the person declines, or has no account for any of those standards/)} an address the site was given is the same on every later visit, until the person changes what the site is given (the contract of a shared address)`, () => {
    expect(askText).toContain("the same on every later visit, until the person changes what the site is given")
  })

  holds(`${where(/^The same question, for every address available to your site/)} askAddresses answers every address the person shares for the standards asked, in the order of standards and within one standard in the order its own function answers them, so several for one standard are possible, and an empty array when the person shares none (the contract of orivon.askAddresses)`, () => {
    expect(askText).toContain('answered with every address the person shares with the site for the standards asked, in the order of `standards` and, within one standard, in the order its own function answers them')
    expect(askText).toContain('It resolves `[]` when the person shares none')
  })
})

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})
