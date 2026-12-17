// The two tables of the Web3sites page that detection answers to, held to the rules: each permission of the table is a rule in
// the table's order, detected as its Detected column says and declared in the shape its Written as column writes; each row
// of "What detection cannot see" is a warning kind whose words start with the reason the page gives. Each row has a small
// project that shows it. The tables are the page's text (docs/build/web3sites.mdx) as it writes them.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { PERMISSION_RULES } from '../src/detect/permissions.ts'
import type { Detected } from '../src/detect/permissions.ts'
import type { Detection, DetectionWarning } from '../src/detect/types.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'

const PERMISSION_TABLE = `
| Permission | Written as | What it allows | Detected |
|---|---|---|---|
| \`net.https.connect\` | \`["api.example.com:443"]\` | \`fetch\`, \`https\` and \`tls\` connections to the hosts listed | When the address is written in your code |
| \`net.tcp.connect\` | \`["irc.libera.chat:6667"]\` | Plain TCP connections, with \`net.connect\` | When the host and port are written in your code |
| \`net.tcp.listen\` | \`{ "local": ["8080"] }\` | A server on the ports listed: \`http.createServer\`, \`net.createServer\` | When the port is a number: \`local\` for a server on \`127.0.0.1\`, \`localhost\` or \`::1\`, \`network\` for one on no host, \`0.0.0.0\` or \`::\`. A port 0, or none, is declared as \`49152-65535\` |
| \`net.udp.bind\` | \`{ "local": ["6881-6889"] }\` | UDP sockets on the ports listed, with \`dgram\` | When the port is a number: \`local\` for a socket bound to \`127.0.0.1\`, \`localhost\` or \`::1\`, \`network\` for one bound to no address, \`0.0.0.0\` or \`::\`. A port 0, or none, is declared as \`49152-65535\` |
| \`net.udp.send\` | \`["*:*"]\` | The hosts a UDP socket may send to | When the host and port are written in your code |
| \`fs\` | \`{ "quotaBytes": 104857600 }\` | Files in a folder that belongs to the site alone. A file elsewhere is reachable only when the person picks it, as through Electron's \`dialog\` | Yes. Add \`quotaBytes\` yourself to ask for a set amount of space |
| \`secrets\` | \`{}\` | Encrypting the site's own data with a key the system keyring protects, with Electron's \`safeStorage\` | Yes |
| \`fetch\` | \`{}\` | Any public address the browser can open, with [\`orivon.fetch\`](./orivon-functions#fetch) | Yes |
| \`web.embed\` | \`{ "origins": ["https://example.com"] }\` | Showing the sites listed inside your page, in Electron's \`<webview>\` tag | When the address is written in your code |
| \`media\` | \`{ "camera": true, "microphone": true, "screen": true }\` | The web's own \`getUserMedia\` and \`getDisplayMedia\`, and Electron's \`desktopCapturer\` | Yes |
| \`integrations\` | \`{ "list": true }\` | The standards the browser supports, with [\`orivon.getStandards\`](./orivon-functions#getstandards) | Yes |
| \`devices\` | \`{ "hid": [{ "vendorId": 4660 }] }\` | USB HID devices that match a filter, through \`navigator.hid\` | No |
| \`protocols\` | \`["magnet"]\` | Being offered links of a scheme, as Electron's \`open-url\` event delivers them. The person chooses which site opens them | When the scheme is written in your code |
`

const CANNOT_SEE_TABLE = `
| In your code | Why it is missed |
|---|---|
| \`net.connect(port, host)\`, with a host the person types in | The host is not in the code |
| A port read from a settings file | The port is not in the code |
| An address a package builds from parts | There is no whole address to read |
| A server on a host read from a setting | Detection picks the narrower reach, this device only |
| A \`<webview>\` that shows an address the person types in | The site is not in the code |
| A set amount of disk space | A size is your decision |
`

/** The rows of a markdown table, each a list of its cells. */
const rowsOf = (table: string): string[][] => table.trim().split('\n').slice(2).map((line) => line.split(' | ').map((cell) => cell.replace(/^\| ?| ?\|$/g, '').trim()))
const code = (cell: string): string => /`([^`]+)`/.exec(cell)?.[1] ?? cell

const PERMISSIONS = rowsOf(PERMISSION_TABLE)
const CANNOT_SEE = rowsOf(CANNOT_SEE_TABLE)

const detectedOf = (cell: string): Detected => (cell.startsWith('Yes') ? 'always' : cell.startsWith('When') ? 'when-written' : 'never')

/** The kinds of value at a path, keys kept and leaves replaced by their type, so that two values of one shape are equal. */
function shapeOf (value: unknown): unknown {
  if (Array.isArray(value)) return [...new Set(value.map(shapeOf).map((one) => JSON.stringify(one)))].map((one) => JSON.parse(one) as unknown)
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shapeOf(inner)]))
  return typeof value
}

const at = (value: unknown, path: string): unknown => path.split('.').reduce<unknown>((node, key) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[key] : undefined), value)

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A site of plain pages whose one script is `main.js`, with more files beside it, loaded as the commands load it. */
function site (main: string, files: Readonly<Record<string, string>> = {}): Project {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-detect-page-'))
  folders.push(dir)
  const all = {
    'orivon.json': '{ "framework": "html" }\n',
    'package.json': '{ "name": "acme-notes", "version": "1.0.0" }\n',
    'index.html': '<!doctype html>\n<html><body><script type="module" src="./main.js"></script></body></html>\n',
    'main.js': main,
    ...files
  }
  for (const [name, text] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  const loaded = loadProject(dir)
  expect(loaded.findings).toEqual([])
  return loaded.project as Project
}

/** One small project for each permission of the table: the code, and what detection declares at the permission's path. */
const ROW_SITES: Readonly<Record<string, { main: string, files?: Record<string, string>, value: unknown }>> = {
  'net.https.connect': { main: "import https from 'node:https'\nhttps.get('https://api.example.com/v1')\n", value: ['api.example.com:443'] },
  'net.tcp.connect': { main: "import net from 'node:net'\nnet.connect(6667, 'irc.libera.chat')\n", value: ['irc.libera.chat:6667'] },
  'net.tcp.listen': { main: "import http from 'node:http'\nhttp.createServer(() => undefined).listen(8080, '127.0.0.1')\n", value: { local: ['8080'] } },
  'net.udp.bind': { main: "import dgram from 'node:dgram'\ndgram.createSocket('udp4').bind(6881, 'localhost')\n", value: { local: ['6881'] } },
  'net.udp.send': { main: "import dgram from 'node:dgram'\ndgram.createSocket('udp4').send('ping', 6881, 'router.example.com')\n", value: ['router.example.com:6881'] },
  fs: { main: "import { writeFile } from 'node:fs/promises'\nawait writeFile('note.txt', 'hello')\n", value: {} },
  secrets: { main: "import { safeStorage } from 'electron'\nsafeStorage.encryptString('token')\n", value: {} },
  fetch: { main: "const page = await orivon.fetch('docs.orivonstack.eth')\n", value: {} },
  'web.embed': { main: '\n', files: { 'index.html': '<!doctype html>\n<html><body>\n<webview src="https://example.com/watch"></webview>\n</body></html>\n' }, value: { origins: ['https://example.com'] } },
  media: { main: 'await navigator.mediaDevices.getUserMedia({ video: true, audio: true })\nawait navigator.mediaDevices.getDisplayMedia()\n', value: { camera: true, microphone: true, screen: true } },
  integrations: { main: 'const standards = await orivon.getStandards()\n', value: { list: true } },
  devices: { main: 'await navigator.hid.requestDevice({ filters: [{ vendorId: 4660 }] })\n', value: undefined },
  protocols: { main: "import { app } from 'electron'\napp.setAsDefaultProtocolClient('magnet')\n", value: ['magnet'] }
}

/** One small project for each row of what detection cannot see, in the table's order, and the line it warns at. */
const WARNING_SITES: readonly { kind: DetectionWarning['kind'], main: string, files?: Record<string, string>, line: number }[] = [
  { kind: 'host', main: "import net from 'node:net'\nnet.connect(6667, prompt('Which server?'))\n", line: 2 },
  { kind: 'port', main: "import net from 'node:net'\nimport settings from './settings.json'\nnet.connect(settings.port, 'irc.libera.chat')\n", files: { 'settings.json': '{ "port": 6667 }\n' }, line: 3 },
  { kind: 'built-address', main: "import net from 'node:net'\nconst host = ['irc', 'libera', 'chat'].join('.')\nnet.connect(6667, host)\n", line: 3 },
  { kind: 'network-reach', main: "import http from 'node:http'\nhttp.createServer(() => undefined).listen(8080, process.env.HOST)\n", line: 2 },
  { kind: 'webview', main: "document.body.innerHTML = '<webview src=\"' + prompt('Which site?') + '\"></webview>'\n", line: 1 },
  { kind: 'quota', main: "import fs from 'node:fs'\nfs.writeFileSync('library.bin', new Uint8Array(512 * 1024 * 1024))\n", line: 2 }
]

/** The words of each warning kind, as detection prints them. */
const WORDS: Readonly<Record<string, string>> = {
  host: words.warnHost('net.tcp.connect', '*:6667'),
  port: words.warnPort('net.tcp.connect', 'irc.libera.chat:<port>'),
  'built-address': words.warnBuiltAddress('net.tcp.connect'),
  'network-reach': words.warnNetworkReach('net.tcp.listen', '8080'),
  webview: words.WARN_WEBVIEW,
  quota: words.WARN_QUOTA
}

describe('the permission table of the Web3sites page', () => {
  it('has a rule for each row, in the table\'s order', () => {
    expect(PERMISSION_RULES.map((rule) => rule.permission)).toEqual(PERMISSIONS.map((row) => code(row[0] ?? '')))
  })

  it.each(PERMISSIONS.map((row) => [code(row[0] ?? ''), row[3] ?? '']))('%s is detected as the Detected column says: %s', (permission, cell) => {
    expect(PERMISSION_RULES.find((rule) => rule.permission === permission)?.detected).toBe(detectedOf(cell))
  })

  it('has a project for each row', () => {
    expect(Object.keys(ROW_SITES)).toEqual(PERMISSIONS.map((row) => code(row[0] ?? '')))
  })

  it.each(PERMISSIONS.map((row) => [code(row[0] ?? ''), code(row[1] ?? '')]))('%s: detection declares what the code writes, in the shape the table writes: %s', async (permission, written) => {
    const fixture = ROW_SITES[permission]
    if (fixture === undefined) throw new Error(`no project for ${permission}`)
    const found = await detect(site(fixture.main, fixture.files))
    expect(at(found.capabilities, permission)).toEqual(fixture.value)
    expect(found.warnings).toEqual([])
    if (fixture.value === undefined) {
      expect(found.uses.map((use) => use.module)).toContain('web')
      return
    }
    const shape = shapeOf(JSON.parse(written) as unknown) as Record<string, unknown>
    // The table writes the quota detection never asks for: "Add quotaBytes yourself".
    if (permission === 'fs') delete shape['quotaBytes']
    expect(shapeOf(fixture.value)).toEqual(shape)
  })
})

describe('the members of orivon the Orivon functions page names, and the page\'s own fetch', () => {
  it.each([
    ['resolve', "const records = await orivon.resolve('freetube.orivonstack.eth')\n"],
    ['askCrypto', 'const standards = await orivon.askCrypto()\n'],
    ['askAddress', "const account = await orivon.askAddress(['ETH_0_1', 'BTC_0_1'])\n"],
    ['askAddresses', "const accounts = await window.orivon.askAddresses(['ETH_0_1', 'BTC_0_1'])\n"]
  ])('orivon.%s asks the person at the call and needs no manifest key: detection reads the call and gives it no row', async (member, main) => {
    const found = await detect(site(main))
    expect(found.uses.map((use) => `${use.module}.${use.member ?? ''}`)).toContain(`orivon.${member}`)
    expect(found.capabilities).toEqual({})
    expect(found.warnings).toEqual([])
  })

  it('orivon.getStandards needs integrations.list, which the browser holds it to', async () => {
    expect((await detect(site('const standards = await window.orivon.getStandards()\n'))).capabilities).toEqual({ integrations: { list: true } })
  })

  it.each([
    ['an ipfs:// address', 'const file = await fetch(`ipfs://${cid}/metadata.json`)\n'],
    ['an ipns:// address', "const index = await fetch('ipns://docs.ipfs.tech/index.html')\n"]
  ])('the page\'s fetch() of %s is read by the browser as orivon.fetch for a site that holds fetch: detection gives the fetch row', async (_case, main) => {
    const found = await detect(site(`const cid = 'bafy'\n${main}`))
    expect(found.capabilities).toEqual({ fetch: {} })
  })

  it('the page\'s fetch() of an address a bundled module keeps in a var and reads inside a callback is a row of the address', async () => {
    const main = 'var LIMIT = 3, CATALOG_URL = `https://catalog.example.com/themes.json`;\nfunction useCatalog () {\n  return load(() => {\n    (async () => { const response = await fetch(CATALOG_URL); return response.json() })()\n  })\n}\nfunction load (run) { run() }\nuseCatalog()\n'
    const found = await detect(site(main))
    expect(found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`)).toEqual(['net.https.connect catalog.example.com:443 main.js:4'])
  })

  it('the page\'s fetch() of a bare name is the site\'s own address, which the browser leaves to the page: no row', async () => {
    expect((await detect(site("const page = await fetch('docs.orivonstack.eth')\n"))).capabilities).toEqual({})
  })
})

describe('what the Web3sites page says detection cannot see', () => {
  it('is a warning kind for each row, in the table\'s order, whose words start with the reason the page gives', () => {
    expect(WARNING_SITES.map((row) => row.kind)).toEqual(['host', 'port', 'built-address', 'network-reach', 'webview', 'quota'])
    expect(CANNOT_SEE.length).toBe(WARNING_SITES.length)
    CANNOT_SEE.forEach((row, index) => {
      const reason = row[1] ?? ''
      expect(WORDS[WARNING_SITES[index]?.kind ?? '']).toMatch(new RegExp(`^${reason.charAt(0).toLowerCase()}${reason.slice(1)}[,:]`))
    })
  })

  it.each(WARNING_SITES.map((row, index) => [CANNOT_SEE[index]?.[0] ?? '', row]))('%s: warns with the file and the line', async (_row, fixture) => {
    const found = await detect(site(fixture.main, fixture.files))
    expect(found.warnings).toEqual([{ kind: fixture.kind, text: WORDS[fixture.kind], file: 'main.js', line: fixture.line }])
  })

  it('leaves out a warning orivon.json answers, as the page\'s own fence does for a host the person types in', async () => {
    const [host] = WARNING_SITES
    const project = site(host?.main ?? '', { 'orivon.json': '{ "framework": "html", "capabilities": { "net": { "tcp": { "connect": ["*:6697"] } } } }\n' })
    expect((await detect(project)).warnings).toEqual([])
  })
})

describe('the Electron example of the page', () => {
  it('declares no permission: the file the person picks is the permission, for that file alone', async () => {
    const dir = fileURLToPath(new URL('./fixtures/detect/react-electron/', import.meta.url))
    const stateDir = mkdtempSync(join(tmpdir(), 'orivon-detect-page-state-'))
    folders.push(stateDir)
    const found = await detect({ ...(loadProject(dir).project as Project), stateDir })
    expect(found.rows).toEqual([])
    expect(found.warnings).toEqual([])
    expect(found.uses.filter((use) => use.member !== null).map((use) => `${use.module}.${use.member ?? ''}:${String(use.line)}`)).toEqual([
      'electron.dialog.showOpenDialog:9', 'fs/promises.readFile:10', 'electron.clipboard.writeText:16'
    ])
  })
})

describe('detectPermissions false', () => {
  const code = "import net from 'node:net'\nimport fs from 'node:fs'\nfs.existsSync('a')\nnet.connect(6667, 'irc.libera.chat')\nnet.connect(6697, prompt('Which server?'))\n"

  it('reads the source as before and warns as before, and the manifest holds what the file declares, each detected use it does not declare a warning at its line', async () => {
    const on = await detect(site(code))
    const off = site(code, { 'orivon.json': '{ "framework": "html", "detectPermissions": false, "capabilities": { "fs": {} } }\n' })
    const detected: Detection = await detect(off)
    expect(detected).toEqual(on)
    expect(detected.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)}`)).toEqual(['host main.js:5'])
    const { manifest, problems } = composeManifest(off, detected)
    expect(manifest.capabilities).toEqual({ fs: {} })
    expect(problems.map((finding) => `${finding.level} ${finding.file}`)).toEqual(['warning main.js:4'])
  })
})

describe('a framework detection does not read', () => {
  it('is one warning that names it, at the line orivon.json or package.json names it, and nothing else', async () => {
    const named = site('\n', { 'orivon.json': '{\n  "framework": "react-router"\n}\n' })
    expect(await detect(named)).toEqual({ uses: [], rows: [], capabilities: {}, warnings: [{ kind: 'not-declared', text: words.detectionReadNothing('React Router'), file: 'orivon.json', line: 2 }] })
    const shown = site('\n', { 'orivon.json': '{}\n', 'package.json': '{\n  "name": "acme",\n  "dependencies": {\n    "gatsby": "^5.0.0"\n  }\n}\n' })
    expect((await detect(shown)).warnings).toEqual([{ kind: 'not-declared', text: words.detectionReadNothing('Gatsby'), file: 'package.json', line: 4 }])
  })
})
