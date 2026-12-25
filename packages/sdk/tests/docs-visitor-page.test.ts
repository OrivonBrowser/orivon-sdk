// What docs/visitor-page.md and docs/visitor-page-promise.md promise, held to the code they describe. The words a visitor reads are asked of the package's own core.js,
// run as a page would load it, so a sentence of the gate that changes fails here and prints the table to paste; the examples of
// `gate` are parsed by the project file's own reader and answered by the page's own function; what `build` does to a page's own
// policy is asked of `fitPage`; and what the page says is promised is held to the tests that hold it.
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes, visitorNoscript, visitorOptions, visitorTags, waitsForGrant } from '../src/bundle/visitor.ts'
import { NO_DETECTION } from '../src/manifest/compose.ts'
import { GATES, parseProjectText } from '../src/project.ts'
import * as words from '../src/words.ts'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const page = (): Promise<string> => readFile(join(ROOT, 'docs', 'visitor-page.md'), 'utf8')
/** The page of what the visitor page promises and what it does not, which `page` leaves to it. */
const promise = (): Promise<string> => readFile(join(ROOT, 'docs', 'visitor-page-promise.md'), 'utf8')
const read = (path: string): Promise<string> => readFile(join(ROOT, path), 'utf8')
const CID = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'

interface Place { hostname: string, pathname: string, search: string, hash: string }
interface View { heading: string, line: string, hint: string, actions: Array<{ id: string, label: string, disabled: boolean }>, note: string }
interface Core {
  WAIT_MS: number
  WORDS: Record<string, string | ((name: string) => string)>
  decide: (facts: { framed: boolean, inOrivon: boolean, mode: string, state: string | undefined, wait?: boolean, node?: boolean }) => string
  targetOf: (place: Place, config: { address?: string, mount?: string }) => string | undefined
  linkFor: (target: string) => string | undefined
  downloadFor: (link: string | undefined) => string
  INSTALLERS: string
  installerFor: (system: string, arch?: string) => string | undefined
  mountOf: (place: Place, config: { address?: string, mount?: string }) => string
  createMemory: (env: { storage: () => Storage, history: { state: unknown, replaceState: (state: unknown, title: string) => void }, mount: string }) => { read: () => string | undefined, write: (value: string) => boolean }
  reduce: (state: string, event: { type: string, focused?: boolean, row?: string }) => { state: string, effect?: string }
  viewOf: (state: string, facts: { link: string | undefined, name: string, phone?: boolean, copied?: boolean, wait?: boolean, local?: boolean }) => View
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
  ['Presses Download Orivon on a computer', 'downloading', { link: LINK, name: '' }],
  ['Is on a phone', 'idle', { link: LINK, name: '', phone: true }],
  ['Is on an ordinary domain, and the project names no `address`', 'idle', { link: undefined, name: '' }],
  ['Presses Download Orivon on a computer', 'downloading', { link: undefined, name: '' }]
]

/** The table the page holds between its markers: the words of `viewOf` for each state, with the ellipsis spelled as three dots, and the note said under the controls. */
function generated (): string {
  const cell = (text: string): string => ascii(text).replaceAll('|', '\\|')
  const rows = STATES.map(([visitor, state, facts]) => {
    const view = core.viewOf(state, facts)
    const says = [view.line, view.hint].filter((part) => part !== '').join(' ')
    const offers = view.actions.map((action) => `${action.label}${action.disabled ? ' (held down)' : ''}`).join('; ') + (view.note === '' ? '' : `, with "${view.note}" under them`)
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
    for (const key of ['title', 'copied', 'selected', 'stuck', 'card', 'invited']) expect(text, key).toContain(`"${ascii(word(key))}"`)
    expect(await read('packages/site/tests/README.md'), 'notInstalled, which the section of what is not measured quotes').toContain(`"${ascii(word('notInstalled'))}"`)
    expect(core.viewOf('not-installed', { link: LINK, name: '' }).line).toBe(word('notInstalled'))
  })

  it('names Open in Orivon by the whole address it carries and Download Orivon by the address that holds the name and the path of the site, with no referrer', async () => {
    const text = await page()
    const whole = core.linkFor('mysite.eth/docs/a?x=1#top') as string
    expect(whole).toBe('orivon:open?u=mysite.eth%2Fdocs%2Fa%3Fx%3D1%23top')
    expect(core.downloadFor(core.linkFor('mysite.eth/docs/a'))).toBe('https://latest.orivonstack.com/#open=mysite.eth%2Fdocs%2Fa')
    expect(core.downloadFor(whole)).toBe('https://latest.orivonstack.com/#open=mysite.eth%2Fdocs%2Fa')
    expect(core.downloadFor(core.linkFor('mysite.eth/docs/a?x=1'))).toBe('https://latest.orivonstack.com/#open=mysite.eth%2Fdocs%2Fa')
    expect(core.downloadFor(core.linkFor('mysite.eth#top'))).toBe('https://latest.orivonstack.com/#open=mysite.eth')
    expect(core.downloadFor(core.linkFor('mysite.eth'))).toBe('https://latest.orivonstack.com/#open=mysite.eth')
    expect(core.downloadFor(undefined)).toBe('https://latest.orivonstack.com/')
    const gate = readFileSync(join(ROOT, 'packages', 'site', 'gate', 'gate.js'), 'utf8')
    expect(gate).toContain("node.setAttribute('rel', 'noreferrer')")
    expect(gate).toContain("node.setAttribute('referrerpolicy', 'no-referrer')")
    for (const part of ['`https://latest.orivonstack.com/#open=<the name and the path of the site>`', '`orivon:open?u=<address>`, made from the address the visitor is on when it is pressed, query and fragment included', 'to Orivon on the visitor\'s own computer', 'goes, in the same tab and with no referrer,']) expect(text, part).toContain(part)
    expect(text).not.toContain('does not learn which site sent the visitor')
    expect(LINK).toBe('orivon:open?u=mysite.eth')
  })

  it('names in the contract the installer Download Orivon starts on each computer, as core.js holds it, and that the page relies on those names', async () => {
    const contract = await read('packages/site/gate/README.md')
    expect(contract).toContain(`\`${core.INSTALLERS}\``)
    for (const [system, arch] of [['windows'], ['mac'], ['mac', 'x86'], ['linux']] as Array<[string, string?]>) {
      const installer = core.installerFor(system, arch) as string
      expect(installer.startsWith(core.INSTALLERS), installer).toBe(true)
      expect(contract, installer).toContain(`\`${installer.slice(core.INSTALLERS.length)}\``)
    }
    expect(contract).toContain("The page relies on these names, which Orivon's `scripts/hosting/pin-releases.sh` keeps in that folder at every release.")
    expect(await page()).toContain('- **Download Orivon** on a computer starts the newest installer of its system ([which](../packages/site/gate/README.md#what-it-stores-and-the-addresses)) and the page stays')
  })

  it('has the links made when they are pressed, from the address the visitor is on then, and the card back where a page took it out, as the gate\'s own tests hold', async () => {
    const keep = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'gate-keep.test.ts'), 'utf8')
    const hold = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold-true.test.ts'), 'utf8')
    for (const part of ['names the address the visitor is on now, where the site changed it without a load', 'does the same for Try again and for Download Orivon', 'puts itself back, as it was, when a page takes it out with the other children of <html>', 'puts itself back a small fixed number of times, and then leaves the page its way', 'is put into the document once it has been read, after <body>, and not while <head> is parsed']) expect(keep, part).toContain(part)
    for (const part of ['makes the link of Open in Orivon from the address the visitor is on when it is pressed', 'stands after <body> once the document is read', 'puts itself back a few times for a page that keeps taking it out, and then leaves it out']) expect(hold, part).toContain(part)
    const text = await page()
    expect(text).toContain('it stands after `<body>` once the document is read, and puts itself back, three times at most, where a page that renders the whole document takes it out')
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
    const bare = parseProjectText('{ "gate": "card" }')
    expect(bare.findings).toEqual([])
    expect(bare.settings?.gate).toBe('card')
    expect(text).toContain('`gate` is a mode as a bare word (`"gate": "card"`)')
  })

  it('says a reader that runs scripts reads the visitor page in mode page and the site in mode card, which the browsers\' own test shows', async () => {
    const hold = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold-true.test.ts'), 'utf8')
    expect(hold).toContain('shows a reader that runs scripts the visitor page, not the site, in page mode, and the site in card mode')
    const text = await page()
    expect(text).toContain('until Continue; a crawler that runs scripts reads it, not the site.')
    expect(text).toContain('can be closed for the tab; a crawler that runs scripts reads the site |')
  })
})

describe('visitor-page.md, in Orivon before the grant', () => {
  const inOrivon = { framed: false, inOrivon: true, mode: 'page', state: undefined }

  it('quotes the words of the page that waits as core.js writes them, and the mark build writes for it', async () => {
    const text = await page()
    for (const key of ['waiting', 'needs', 'needsLocal']) expect(text, key).toContain(`"${word(key)}"`)
    expect(core.viewOf('idle', { link: LINK, name: '', wait: true })).toEqual({ heading: word('waiting'), line: word('needs'), hint: '', actions: [], note: '' })
    expect(core.viewOf('idle', { link: LINK, name: '', wait: true, local: true })).toEqual({ heading: word('waiting'), line: word('needsLocal'), hint: '', actions: [], note: '' })
    expect(visitorTags('', { mode: 'page', wait: true })).toContain(' data-wait="grant"></script>')
    expect(text).toContain('`build` adds `data-wait="grant"` to the second tag')
    expect(text).toContain('## In Orivon, before the grant')
    expect(text).toContain('and inside Orivon it only [waits](#in-orivon-before-the-grant).')
  })

  it('has the page wait in Orivon for a marked site while the tab has no process, and nowhere else, as decide answers', () => {
    expect(core.decide({ ...inOrivon, wait: true, node: false })).toBe('wait')
    expect(core.decide({ ...inOrivon, wait: true, node: true })).toBe('none')
    expect(core.decide({ ...inOrivon, wait: false, node: false })).toBe('none')
    expect(core.decide({ ...inOrivon, inOrivon: false, wait: true, node: false })).toBe('page')
  })

  it('says what makes a site wait, as build decides it', async () => {
    expect(waitsForGrant({ fs: {} }, NO_DETECTION)).toBe(true)
    expect(waitsForGrant({}, { ...NO_DETECTION, uses: [{ module: 'path', member: null, args: [], file: 'a.js', line: 1, column: 1, own: true, package: null, role: 'page' }] })).toBe(true)
    expect(waitsForGrant({}, NO_DETECTION)).toBe(false)
    expect(await page()).toContain('Where the manifest declares a capability or the site imports Node or `electron`')
  })

  it('says off places nothing, so nothing waits and the scripts throw before the grant', async () => {
    expect(visitorOptions({ mode: 'off', wait: true })).toEqual({})
    expect(core.decide({ ...inOrivon, mode: 'off', wait: true, node: false })).toBe('none')
    const text = await page()
    expect(text).toContain('| **`off`** | Nothing: no tag, no file, and no wait in Orivon |')
    expect(text).toContain('With `off` nothing waits: your scripts throw before the grant.')
  })

  it('is provisional, and the tests\' page names what no test measures of it', async () => {
    expect(await page()).toContain('*Provisional*: not run in Orivon.')
    expect(await read('packages/site/tests/README.md')).toContain('Whether Orivon reads the link to the manifest while the page waits for the grant.')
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
    const files = [...text.matchAll(/```json\n(\{ "build"[^\n]*\})\n```/g)].map((match) => match[1] as string)
    expect(files.length).toBeGreaterThanOrEqual(2)
    for (const file of files) expect(parseProjectText(file).findings.map((finding) => finding.what), file).toEqual([])
    const gates = files.map((file) => parseProjectText(file).settings?.gate)
    expect(gates).toContainEqual({ mode: 'page', address: 'mysite.eth' })
    expect(gates).toContainEqual({ address: 'mysite.eth', mount: '/repo' })
  })

  it('reads an escaped letter or digit in the name of a gateway path as the plain character, and no other escape', async () => {
    expect(await page()).toContain('- **A gateway path** whose name holds an escaped letter, digit or one of `-._~` (`/ipfs/bafy%62...`) is read as the plain character, and no other escape is.')
    const target = (name: string): string | undefined => core.targetOf(at(`https://ipfs.io/ipfs/${name}/docs/`), {})
    expect(CID.startsWith('bafyb')).toBe(true)
    expect(target(CID.replace('bafyb', 'bafy%62'))).toBe(`ipfs://${CID}/docs/`)
    expect(target(CID.replace('bafyb', 'bafy%62'))).toBe(target(CID))
    expect(core.mountOf(at(`https://ipfs.io/ipfs/${CID.replace('bafyb', 'bafy%62')}/`), {})).toBe(`/ipfs/${CID}`)
    expect(target(CID.replace('bafyb', 'bafy%2f'))).toBeUndefined()
  })

  it('refuses an address with a path or an https address, and a mount that is no path, as the page would', () => {
    const refused = (gate: string): string[] => parseProjectText(`{ "gate": ${gate} }`).findings.map((finding) => finding.what)
    expect(refused('{ "address": "mysite.eth/about" }')).toEqual([words.projectGateAddress('mysite.eth/about')])
    expect(refused('{ "address": "https://mysite.eth" }')).toEqual([words.projectGateAddress('https://mysite.eth')])
    expect(refused('{ "mount": "repo" }')).toEqual([words.projectGateMount('repo')])
    expect(refused('{ "mount": "/repo?x=1" }')).toEqual([words.projectGateMount('/repo?x=1')])
  })

  it('says that check hints a project with a build and no address, in the words it uses', async () => {
    expect(words.reachVisitorNoAddress.startsWith('gate has no address, so a visitor on an ordinary domain is offered the download')).toBe(true)
    expect(await page()).toContain('`check` hints')
  })
})

describe('visitor-page.md, what build writes', () => {
  it('names the seven files and the folder, the two tags as build writes them, the text for no JavaScript and the line build prints', async () => {
    const text = await page()
    expect([...VISITOR_FILES]).toEqual(['core.js', 'gate.js', 'gate.css', 'orivon-mark.png', 'noscript.html', 'default-icon.svg', 'default-background.svg'])
    for (const name of VISITOR_FILES) expect(text, name).toContain(`\`${name}\``)
    expect(text).toContain(`<out>/${VISITOR_FOLDER}/`)
    expect(text).toContain(visitorTags('', { mode: 'page', address: 'mysite.eth' }))
    expect(visitorTags('docs/', { mode: 'card' })).toBe('<script src="../orivon-gate/core.js"></script><script src="../orivon-gate/gate.js" data-mode="card"></script>')
    expect(text).toContain('one `../` before `orivon-gate` for each folder a page stands in')
    expect(visitorNoscript()).toContain('You are accessing a Web3site.')
    expect(visitorTags('', { mode: 'page', address: 'mysite.eth' })).not.toMatch(/async|defer|module/)
    expect(text).toContain('never `async`, `defer` or `type="module"`')
    expect(text).toContain(words.buildVisitor(1, 'page'))
  })

  it('has the tags and the link in the form of the page\'s own scripts, as build writes them, and points to the page that says what each form finds', async () => {
    const text = await page()
    for (const part of ['`build` writes the tags, the link to the manifest and the files its inline scripts move into as the scripts it runs do: from the root (`/orivon-gate/core.js`, `/orivon-gate/gate.js`, `/.well-known/orivon.json`) where all are and relative where any is not, and as its style sheets do where it has no script. A `<base href="/">` counts for what stands after it, and a page with no file of its own gets the relative form ([what each finds](site-routing.md#addresses-of-scripts-and-style-sheets))']) expect(text, part).toContain(part)
    expect(visitorTags('docs/', { mode: 'card' }, 'root')).toBe('<script src="/orivon-gate/core.js"></script><script src="/orivon-gate/gate.js" data-mode="card"></script>')
    const fitted = (head: string): string => fitPage(`<!doctype html><html><head><title>t</title>${head}</head><body></body></html>`, 'inbox/index.html', visitorOptions({ mode: 'page', address: 'mysite.eth' })).text
    for (const head of ['<script type="module" src="/assets/app.js"></script>', '<link rel="stylesheet" href="/app.css">', '<base href="/"><script src="./app.js"></script>']) {
      expect(fitted(head), head).toContain('<script src="/orivon-gate/core.js"></script><script src="/orivon-gate/gate.js" data-address="mysite.eth"></script>')
      expect(fitted(head), head).toContain('<link rel="orivon-manifest" href="/.well-known/orivon.json">')
    }
    for (const head of ['<script src="./assets/app.js"></script>', '<p>nothing to load</p>']) {
      expect(fitted(head), head).toContain('<script src="../orivon-gate/core.js"></script>')
      expect(fitted(head), head).toContain('<link rel="orivon-manifest" href="../.well-known/orivon.json">')
    }
  })

  it('places the tags ahead of the first script and stylesheet of a page, with the link to the manifest before them, and the text first in its body, and changes no other byte', async () => {
    const source = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n<link rel="stylesheet" href="a.css">\n</head>\n<body>\n<p>x</p>\n</body>\n</html>\n'
    const placed = fitPage(source, 'index.html', visitorOptions({ mode: 'page' })).text
    const tags = visitorTags('', { mode: 'page' })
    const link = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
    expect(placed.replace(`${link}\n${tags}\n`, '').replace(visitorNoscript().trim(), '')).toBe(fitPage(source, 'index.html').text.replace(`${link}\n`, ''))
    expect(placed.indexOf(tags)).toBeLessThan(placed.indexOf('<link rel="stylesheet"'))
    expect(placed.indexOf(link)).toBe(placed.indexOf(tags) - link.length - 1)
    expect(placed.indexOf(link)).toBeGreaterThan(placed.indexOf('<title>'))
    expect(await page()).toContain('It writes two script tags ahead of the first script or stylesheet of every page, with the link to the manifest before them,')
    expect(placed.indexOf(visitorNoscript().trim())).toBe(placed.indexOf('<body>') + '<body>'.length)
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
    expect(fitted.findings.map((finding) => [finding.level, finding.what])).toEqual([['warning', words.pageMetaPolicyVisitor(1, ['style-src', 'img-src'], ['unstyled', 'without its pictures'])]])
    expect(fitted.text).toContain(`content="script-src 'self'; style-src 'none'; img-src data:"`)
    const text = await page()
    for (const part of ['`style-src`', '`img-src`', '`default-src`', 'unstyled', 'without its pictures']) expect(text, part).toContain(part)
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

  it('says a header policy that allows scripts by nonce only refuses the two tags, which carry none, as the browsers\' own test sends one; hashes only is marked provisional', async () => {
    const hold = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold-true.test.ts'), 'utf8')
    expect(hold).toContain('is refused by a policy that allows scripts by nonce only, as by one that allows hashes only: the site runs, with no gate')
    expect(hold).toContain("headers: nonce")
    expect(visitorTags('', { mode: 'page' })).not.toContain('nonce')
    const text = await page()
    expect(text).toContain('One that allows scripts by nonce only refuses the two tags, which carry none, and the site then opens as if there were no visitor page: `packages/site/tests/browser/hold-true.test.ts` holds it in the three engines. *Provisional* for hashes only: no test sends one.')
    expect(text).not.toContain('no test here sends one')
  })
})

describe('visitor-page-promise.md, what is promised', () => {
  it('names the real-browser tests that hold that no script of the site runs and that a file fetched ahead is never run, and they exist', async () => {
    const hold = await readFile(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold.test.ts'), 'utf8')
    expect(hold).toContain('keeps every kind of site script from running')
    expect(hold).toContain('what a browser fetched ahead of it is never run')
    expect(hold).toContain('leaves the site running where a list of allowed policy names leaves the gate out')
    expect(hold).toContain('still starts the site once the visitor goes on')
    expect(hold).toContain('makes every request to the site')
    const text = await promise()
    expect(text).toContain('`packages/site/tests/browser/hold.test.ts`')
    expect(text).toContain('**No script of the site runs before the visitor continues.**')
  })

  it('says where the gate cannot hold the site it shows the card and the site runs, and a module tag does nothing, as the gate\'s tests hold', async () => {
    const hold = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold-true.test.ts'), 'utf8')
    for (const part of [
      'holds nothing for an async gate tag that runs while the document is still being read: the site runs, the card shows, no page',
      'holds nothing for a gate tag another script inserted, and a module tag does nothing at all',
      'shows the card of a gate tag that ran after the document was read (a deferred one), where it can hold nothing',
      'does nothing the second time a gate file is loaded, in %s mode: one gate, one card or page'
    ]) expect(hold, part).toContain(part)
    expect(readFileSync(join(ROOT, 'packages', 'site', 'gate', 'gate.js'), 'utf8')).toContain('document.currentScript')
    const text = await promise()
    for (const part of ['**Where it cannot hold the site it shows the card, and the site runs**: for a tag loaded late (`defer`), an `async` tag, one a script inserted. A module tag does nothing; a file loaded twice draws once.', 'where the two tags are classic scripts the parser read']) expect(text, part).toContain(part)
  })

  it('says a visitor page nobody can see lets the site start as after Continue, as the gate\'s tests hold', async () => {
    const hold = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold-true.test.ts'), 'utf8')
    for (const part of ['starts the site when a style ahead of the gate leaves no %s on the page, once, with no reload loop', 'starts the site when the page is hidden after it was drawn, and the site then shows with its card', 'starts the site when something takes the gate out of the document']) expect(hold, part).toContain(part)
    expect(await promise()).toContain('So does a visitor page nobody can see (a style hides it, or it was taken out of the document): the site starts as after Continue.')
  })

  it('says how a page nobody can see starts the site, and that a tablet is told what a phone is told, as the gate\'s tests hold', async () => {
    const choice = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'gate-choice.test.ts'), 'utf8')
    const flow = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'gate-flow.test.ts'), 'utf8')
    for (const part of ['starts the site by a reload once at most, whatever the storage does', 'does not reload where nothing can keep the choice', 'keeps the choice but does not reload a page that is itself a reload']) expect(choice, part).toContain(part)
    for (const part of ['is told what a phone is told, with the download address that names the link', 'stays a computer and is offered Open in Orivon']) expect(flow, part).toContain(part)
    expect(await page()).toContain('a phone or a tablet (an Android browser, an iPad) and a system the page cannot tell go to `https://latest.orivonstack.com/#open=')
    const text = await promise()
    for (const part of ['It does so by one reload, where the choice can be kept and the load is known not to be a reload; else, and for a hiding the browser does not report (a clip, a scale of zero, an element on top), the page stays blank.', 'for that history entry and not the tab']) expect(text, part).toContain(part)
  })

  it('says what the gate does where a browser cannot tell a reload and where a site clears session storage, as the gate\'s tests hold, and why the scripts never call window.stop()', async () => {
    const choice = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'gate-choice.test.ts'), 'utf8')
    for (const part of ['starts the site by one reload with no click at most over 25 loads, and none where the browser cannot tell a reload', 'reads the older `performance.navigation` where the browser has no navigation entry', 'keeps the choice and reloads nothing where the browser cannot say whether a load is a reload', 'shows the page again after a site cleared session storage, and a page nobody can see stays blank at a reload']) expect(choice, part).toContain(part)
    const gate = readFileSync(join(ROOT, 'packages', 'site', 'gate', 'gate.js'), 'utf8')
    expect(gate).toContain("performance.getEntriesByType('navigation')")
    expect(gate).toContain('performance.navigation?.type')
    expect(gate).toContain('reloaded() === false')
    expect(readFileSync(join(ROOT, 'packages', 'site', 'tests', 'gate-served.test.ts'), 'utf8')).toContain('and never stops the window, which leaves Chromium with nothing drawn')
    const contract = await read('packages/site/gate/README.md')
    for (const part of ['or a Mac user agent with more than one touch point: an iPad names itself a Mac', 'or this load is itself a reload or\n  cannot be told from one (neither a navigation entry nor `performance.navigation`)', "A site that\n  clears all of session storage clears the choice (`orivon-gate:state:<mount>`) with it: the page shows again at the next load, and a page nobody can see stays\n  blank at a reload. Such a site removes its own keys instead."]) expect(contract, part).toContain(part)
    expect(await read('packages/site/tests/README.md')).toContain('The gate never calls `window.stop()`: it would keep the site\naway in Firefox and WebKit, but Chromium draws nothing in a document that was stopped inside a script of its head.')
  })

  it('keeps the choice under the site\'s gateway path, so two sites of one gateway origin are apart, and any page of that origin can write it', async () => {
    const mine = `/ipfs/${CID}`
    expect(core.mountOf(at(`https://ipfs.io/ipfs/${CID}/docs/`), {})).toBe(mine)
    const items = new Map<string, string>()
    const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) } } as unknown as Storage
    const memory = (mount: string): ReturnType<Core['createMemory']> => core.createMemory({ storage: () => storage, history: { state: null, replaceState: () => undefined }, mount })
    memory(mine).write('continue')
    expect([...items.keys()]).toEqual([`orivon-gate:state:${mine}`])
    expect(memory('/ipfs/bafyother').read()).toBeUndefined()
    items.set('orivon-gate:state:/ipfs/bafyother', 'continue')
    expect(memory('/ipfs/bafyother').read()).toBe('continue')
    expect(await promise()).toContain("under the site's gateway path, which keeps two sites of one gateway origin apart as a convenience, not a boundary: another page of that origin can write it")
  })

  it('says the download address holds the name and the path of the site and never the query or the fragment, the link being the one that carries the whole address', async () => {
    expect(await promise()).toContain("**That the download page learns nothing of the site.** Its address holds the name and the path of the site and never the query or the fragment; Open in Orivon carries the whole address, to the visitor's own computer.")
    expect(core.downloadFor(core.linkFor('mysite.eth/docs/a?x=1#top'))).toBe('https://latest.orivonstack.com/#open=mysite.eth%2Fdocs%2Fa')
  })

  it('says a visitor\'s own style sheet is not run, since the engines of the driver take none', async () => {
    const hold = readFileSync(join(ROOT, 'packages', 'site', 'tests', 'browser', 'hold-true.test.ts'), 'utf8')
    expect(hold).toContain("starts the site where a style of the visitor\\'s own, which outranks every style of a page, hides the gate (where the engine takes one from its profile)")
    expect(await read('packages/site/tests/README.md')).toContain("A visitor's own style sheet that hides the visitor page is not run: the tests use the site's.")
  })

  it('leaves what is not measured to the tests\' page, which holds the section whole, and points to it', async () => {
    const tests = await read('packages/site/tests/README.md')
    const section = tests.slice(tests.indexOf('## Not measured'))
    for (const part of ['*Provisional*, each with what would settle it:', '`MEASURED` in `core.js` is empty', "(Playwright's WebKit, not Safari)", 'That `https://latest.orivonstack.com/` reads `#open=`, and that `https://latest.orivonstack.eth.limo/` serves each', 'are not held by a test of this repository: the browser tests answer both addresses themselves.']) expect(section, part).toContain(part)
    expect(await promise()).not.toContain('## Not measured')
    expect(await promise()).toContain('what is not measured, with what would settle it, is in [the tests\' page](../packages/site/tests/README.md#not-measured)')
  })

  it('says the browser may fetch the site\'s files ahead and never run them, and that what is not measured is provisional', async () => {
    const text = await promise()
    expect(text).toContain('may fetch')
    expect(text).toContain('It is provisional.')
    expect(await page()).toContain('Provisional')
  })
})
