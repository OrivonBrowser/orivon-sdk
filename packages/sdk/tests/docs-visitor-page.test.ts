// What docs/visitor-page.md promises, held to the code it describes. The words a visitor reads are asked of the package's own core.js,
// run as a page would load it, so a sentence of the gate that changes fails here and prints the table to paste; the examples of
// `gate` are parsed by the project file's own reader and answered by the page's own function; what `build` does to a page's own
// policy is asked of `fitPage`; and what the page says is promised is held to the tests that hold it.
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes, visitorNoscript, visitorOptions, visitorTags } from '../src/bundle/visitor.ts'
import { GATES, parseConfig } from '../src/config.ts'
import * as words from '../src/words.ts'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const page = (): Promise<string> => readFile(join(ROOT, 'docs', 'visitor-page.md'), 'utf8')
const CID = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'

interface Place { hostname: string, pathname: string, search: string, hash: string }
interface View { heading: string, line: string, hint: string, actions: Array<{ id: string, label: string, disabled: boolean }> }
interface Core {
  WAIT_MS: number
  WORDS: Record<string, string | ((name: string) => string)>
  decide: (facts: { framed: boolean, inOrivon: boolean, mode: string, state: string | undefined }) => string
  targetOf: (place: Place, config: { address?: string, mount?: string }) => string | undefined
  linkFor: (target: string) => string | undefined
  downloadFor: (link: string | undefined) => string
  reduce: (state: string, event: { type: string, focused?: boolean, row?: string }) => { state: string, effect?: string }
  viewOf: (state: string, facts: { link: string | undefined, name: string, phone?: boolean, copied?: boolean }) => View
}

/** The functions of the package's `core.js`, handed over as the second script receives them. */
function loadCore (): Core {
  const listeners: Array<(event: { detail: { core?: Core } }) => void> = []
  const document = { addEventListener: (_type: string, listener: (typeof listeners)[number]) => { listeners.push(listener) }, removeEventListener: () => undefined }
  vm.runInContext(visitorBytes('core.js').toString('utf8'), vm.createContext({ document }))
  const detail: { core?: Core } = {}
  for (const listener of listeners) listener({ detail })
  return detail.core as Core
}

const core = loadCore()
const word = (key: string): string => core.WORDS[key] as string
const ascii = (text: string): string => text.replaceAll('…', '...')

function at (address: string): Place {
  const url = new URL(address)
  return { hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash }
}

const BEGIN = '<!-- visitor-states:begin -->'
const END = '<!-- visitor-states:end -->'
const LINK = core.linkFor('mysite.eth') as string

/** What the visitor does, the state of the page it leads to, and what the page is given. */
const STATES: ReadonlyArray<readonly [string, string, Parameters<Core['viewOf']>[1]]> = [
  ['Opens the site', 'idle', { link: LINK, name: '' }],
  ['Presses Open in Orivon', 'opening', { link: LINK, name: '' }],
  ['Then the page loses the focus or is hidden', 'opened', { link: LINK, name: 'mysite.eth' }],
  [`Then the page keeps the focus for ${String(core.WAIT_MS / 1000)} s`, 'unsure', { link: LINK, name: '' }],
  ['Is on a phone', 'idle', { link: LINK, name: '', phone: true }],
  ['Is on an ordinary domain, and the project names no `address`', 'idle', { link: undefined, name: '' }]
]

/** The table the page holds between its markers: the words of `viewOf` for each state, with the ellipsis spelled as three dots. */
function generated (): string {
  const cell = (text: string): string => ascii(text).replaceAll('|', '\\|')
  const rows = STATES.map(([visitor, state, facts]) => {
    const view = core.viewOf(state, facts)
    const says = [view.line, view.hint].filter((part) => part !== '').join(' ')
    const offers = view.actions.map((action) => `${action.label}${action.disabled ? ' (held down)' : ''}`).join('; ')
    return `| ${visitor} | ${cell(says)} | ${cell(offers)} |`
  })
  return ['| The visitor | The page says | And offers |', '|---|---|---|', ...rows].join('\n')
}

describe('visitor-page.md, what a visitor sees', () => {
  it('holds between its markers the words the visitor page gives each state, as core.js writes them', async () => {
    const text = await page()
    const from = text.indexOf(BEGIN)
    const to = text.indexOf(END)
    expect(from, 'the begin marker').toBeGreaterThan(-1)
    expect(to, 'the end marker').toBeGreaterThan(from)
    expect(text.slice(from + BEGIN.length, to).trim(), `replace what stands between the markers of docs/visitor-page.md with:\n\n${generated()}\n`).toBe(generated())
  })

  it('quotes the heading, the words of copying, of a browser that keeps no choice and of the card, and the state that is never reached', async () => {
    const text = await page()
    for (const key of ['title', 'copied', 'selected', 'stuck', 'card', 'notInstalled']) expect(text, key).toContain(`"${ascii(word(key))}"`)
    expect(core.viewOf('not-installed', { link: LINK, name: '' }).line).toBe(word('notInstalled'))
  })

  it('names Download Orivon by the address it carries, which holds the very value the link does, and the one the phone is sent to', async () => {
    const text = await page()
    expect(core.downloadFor(LINK)).toBe('https://latest.orivonstack.com/#open=mysite.eth')
    expect(text).toContain('`https://latest.orivonstack.com/#open=<the address in the link>`')
    expect(text).toContain(`\`orivon:open?u=<address>\``)
    expect(LINK).toBe('orivon:open?u=mysite.eth')
  })

  it('has no state that starts the download by itself, since no browser is measured: the wait ends in a question for every page', () => {
    expect(readFileSync(join(ROOT, 'packages', 'site', 'gate', 'core.js'), 'utf8')).toContain('const MEASURED = Object.freeze([])')
    expect(core.reduce('opening', { type: 'elapsed', focused: true, row: 'any browser and system' })).toEqual({ state: 'unsure' })
    expect(core.reduce('opening', { type: 'elapsed', focused: false })).toEqual({ state: 'opened' })
    for (const sign of ['blurred', 'hidden']) expect(core.reduce('opening', { type: sign }), sign).toEqual({ state: 'opened' })
    expect(core.WAIT_MS).toBe(2500)
  })
})

describe('visitor-page.md, the modes', () => {
  const facts = (mode: string, state: string | undefined, over: object = {}): Parameters<Core['decide']>[0] => ({ framed: false, inOrivon: false, mode, state, ...over })

  it('has page replace the site until the visitor continues, card let it run, and off place nothing, as `decide` answers', async () => {
    expect(GATES).toEqual(['page', 'card', 'off'])
    expect(GATES.map((mode) => core.decide(facts(mode, undefined)))).toEqual(['page', 'card', 'none'])
    expect(core.decide(facts('page', 'continue'))).toBe('card')
    expect(core.decide(facts('page', 'closed'))).toBe('page')
    expect(core.decide(facts('card', 'closed'))).toBe('none')
    for (const mode of GATES) expect(core.decide(facts(mode, undefined, { inOrivon: true })), mode).toBe('none')
    for (const mode of GATES) expect(core.decide(facts(mode, undefined, { framed: true })), mode).toBe('none')
    const text = await page()
    for (const mode of GATES) expect(text, mode).toContain(`| **\`${mode}\`** |`)
    expect(visitorOptions({ mode: 'off' })).toEqual({})
    const bare = parseConfig('{ "sdk": 1, "gate": "card" }')
    expect(bare.findings).toEqual([])
    expect(bare.config?.gate).toBe('card')
    expect(text).toContain('`gate` is a mode as a bare word (`"gate": "card"`)')
  })
})

/** The visitor's address, what `gate` holds, and the address the visitor page hands Orivon, as the page writes the three. */
const EXAMPLES: ReadonlyArray<{ kind: string, on: string, gate: object, shown: string }> = [
  { kind: 'On a gateway', on: `https://ipfs.io/ipfs/${CID}/docs/`, gate: {}, shown: '' },
  { kind: 'On a name', on: 'https://mysite.eth.limo/about', gate: {}, shown: '' },
  { kind: 'On an ordinary domain', on: 'https://shop.example.com/about', gate: { address: 'mysite.eth' }, shown: '"address": "mysite.eth"' },
  { kind: 'On an ordinary domain, under a path', on: 'https://user.github.io/repo/about', gate: { address: 'mysite.eth', mount: '/repo' }, shown: '"address": "mysite.eth", "mount": "/repo"' }
]

describe('visitor-page.md, address and mount', () => {
  it('has a row for a gateway, a name, an ordinary domain and an ordinary domain under a path, each as `targetOf` answers it', async () => {
    const text = await page()
    for (const { kind, on, gate, shown } of EXAMPLES) {
      const target = (core.targetOf(at(on), gate) as string).replace(CID, '<cid>')
      const row = `| ${kind} | \`${on.replace(CID, '<cid>')}\` | ${shown === '' ? 'nothing' : `\`${shown}\``} | \`${target}\` |`
      expect(text, row).toContain(row)
    }
    expect(core.targetOf(at('https://shop.example.com/about'), {})).toBeUndefined()
  })

  it('shows project files the project file\'s own reader accepts with no finding, and each gate they carry', async () => {
    const text = await page()
    const files = [...text.matchAll(/```json\n(\{ "sdk": 1[^\n]*\})\n```/g)].map((match) => match[1] as string)
    expect(files.length).toBeGreaterThanOrEqual(2)
    for (const file of files) expect(parseConfig(file).findings.map((finding) => finding.what), file).toEqual([])
    const gates = files.map((file) => parseConfig(file).config?.gate)
    expect(gates).toContainEqual({ mode: 'page', address: 'mysite.eth' })
    expect(gates).toContainEqual({ address: 'mysite.eth', mount: '/repo' })
  })

  it('refuses an address with a path or an https address, and a mount that is no path, as the page would', () => {
    const refused = (gate: string): string[] => parseConfig(`{ "sdk": 1, "gate": ${gate} }`).findings.map((finding) => finding.what)
    expect(refused('{ "address": "mysite.eth/about" }')).toEqual([words.configGateAddress('mysite.eth/about')])
    expect(refused('{ "address": "https://mysite.eth" }')).toEqual([words.configGateAddress('https://mysite.eth')])
    expect(refused('{ "mount": "repo" }')).toEqual([words.configGateMount('repo')])
    expect(refused('{ "mount": "/repo?x=1" }')).toEqual([words.configGateMount('/repo?x=1')])
  })

  it('says that check hints a project with a build and no address, in the words it uses', async () => {
    expect(words.reachVisitorNoAddress.startsWith('gate has no address, so a visitor on an ordinary domain is offered the download')).toBe(true)
    expect(await page()).toContain('`check` hints')
  })
})

describe('visitor-page.md, what build writes', () => {
  it('names the five files and the folder, the two tags as build writes them, the text for no JavaScript and the line build prints', async () => {
    const text = await page()
    expect([...VISITOR_FILES]).toEqual(['core.js', 'gate.js', 'gate.css', 'orivon-mark.png', 'noscript.html'])
    for (const name of VISITOR_FILES) expect(text, name).toContain(`\`${name}\``)
    expect(text).toContain(`<out>/site/${VISITOR_FOLDER}/`)
    expect(text).toContain(visitorTags('', { mode: 'page', address: 'mysite.eth' }))
    expect(visitorTags('docs/', { mode: 'card' })).toBe('<script src="../orivon-gate/core.js"></script><script src="../orivon-gate/gate.js" data-mode="card"></script>')
    expect(text).toContain('one `../` before `orivon-gate` for each folder a page stands in')
    expect(visitorNoscript()).toContain('You are accessing a Web3site.')
    expect(visitorTags('', { mode: 'page', address: 'mysite.eth' })).not.toMatch(/async|defer|module/)
    expect(text).toContain('never `async`, `defer` or `type="module"`')
    expect(text).toContain(words.buildVisitor(1, 'page'))
  })

  it('places the tags ahead of the first script and stylesheet of a page and the text first in its body, and changes no other byte', () => {
    const source = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n<link rel="stylesheet" href="a.css">\n</head>\n<body>\n<p>x</p>\n</body>\n</html>\n'
    const placed = fitPage(source, 'index.html', visitorOptions({ mode: 'page' })).text
    const tags = visitorTags('', { mode: 'page' })
    expect(placed.replace(`${tags}\n`, '').replace(visitorNoscript(), '')).toBe(fitPage(source, 'index.html').text)
    expect(placed.indexOf(tags)).toBeLessThan(placed.indexOf('<link rel="stylesheet"'))
    expect(placed.indexOf(tags)).toBeGreaterThan(placed.indexOf('<title>'))
    expect(placed.indexOf(visitorNoscript())).toBe(placed.indexOf('<body>') + '<body>'.length)
  })
})

describe('visitor-page.md, a page\'s own policy', () => {
  const policy = (content: string): string => `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${content}"><title>t</title></head><body></body></html>`
  const fit = (content: string): ReturnType<typeof fitPage> => fitPage(policy(content), 'index.html', visitorOptions({ mode: 'page' }))

  it('gains \'self\' in its script-src, with a hint, when it lacks one', async () => {
    const fitted = fit("script-src 'sha256-AB='")
    expect(fitted.text).toContain(`content="script-src 'self' 'sha256-AB='"`)
    expect(fitted.findings.map((finding) => [finding.level, finding.what])).toEqual([['hint', words.pageMetaPolicyPatched(1)]])
    expect(await page()).toContain("`'self'` in its `script-src`")
  })

  it('is left as written, with one warning that names the directive and what the visitor page then lacks, when it would refuse its stylesheet or mark', async () => {
    const fitted = fit("script-src 'self'; style-src 'none'; img-src data:")
    expect(fitted.findings.map((finding) => [finding.level, finding.what])).toEqual([['warning', words.pageMetaPolicyVisitor(1, ['style-src', 'img-src'], ['unstyled', 'without its mark'])]])
    expect(fitted.text).toContain(`content="script-src 'self'; style-src 'none'; img-src data:"`)
    const text = await page()
    for (const part of ['`style-src`', '`img-src`', '`default-src`', 'unstyled', 'without its mark']) expect(text, part).toContain(part)
  })

  it('is warned of when its script-src has \'strict-dynamic\', which ignores \'self\'', async () => {
    expect(fit("script-src 'nonce-x' 'strict-dynamic'; style-src 'self'").findings.map((finding) => finding.level)).toEqual(['warning'])
    expect(await page()).toContain('`strict-dynamic`')
  })

  it('draws no finding for a trusted-types list that leaves the gate out, which the page then leaves the site running under, by the policy name it asks for', async () => {
    expect(fit("require-trusted-types-for 'script'; trusted-types app; script-src 'self'; style-src 'self'; img-src 'self'").findings).toEqual([])
    expect(readFileSync(join(ROOT, 'packages', 'site', 'gate', 'gate.js'), 'utf8')).toContain("const POLICY = 'orivon-gate'")
    expect(await page()).toContain('`trusted-types` list that omits `orivon-gate`')
  })
})

describe('visitor-page.md, what is promised', () => {
  it('names the real-browser tests that hold that no script of the site runs and that a file fetched ahead is never run, and they exist', async () => {
    const hold = await readFile(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold.test.ts'), 'utf8')
    expect(hold).toContain('keeps every kind of site script from running')
    expect(hold).toContain('what a browser fetched ahead of it is never run')
    expect(hold).toContain('leaves the site running where a list of allowed policy names leaves the gate out')
    expect(hold).toContain('still starts the site once the visitor goes on')
    expect(hold).toContain('makes every request to the site')
    const text = await page()
    expect(text).toContain('`packages/site/tests/browser/hold.test.ts`')
    expect(text).toContain('**No script of the site runs before the visitor continues.**')
  })

  it('says the browser may fetch the site\'s files ahead and never run them, and that what is not measured is provisional', async () => {
    const text = await page()
    expect(text).toContain('may fetch')
    expect(text).toContain('Provisional')
  })
})
