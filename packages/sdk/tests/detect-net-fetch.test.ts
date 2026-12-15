// `net.fetch` and the `fetch` of a session are main's network: a request to another origin leaves through the shim's own client
// and needs the host in the Web3site's network permissions, as a page's `fetch` does. Detection reads them as it reads `fetch`:
// a written address is a row, an address of the site's own is none, and one it cannot read is a warning at the line. A session
// is the one `session.defaultSession` is, one `session.fromPartition` or `fromPath` answers, or one a window's `webContents`
// holds, followed through the names and properties that hold it.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { scanSource } from '../src/detect/scan.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'
import { readSite, siteFiles } from './detect-site-support.ts'

const HTTPS = (host: string, line: number, port = 443): string => `net.https.connect ${host}:${String(port)} main.js:${String(line)}`

describe('net.fetch to an address the code writes', () => {
  it('declares the host of an https address, as an import, a require and a destructured require reach it', async () => {
    const found = await readSite([
      "import { net } from 'electron'",
      "const { net: viaRequire } = require('electron')",
      "await net.fetch('https://api.example.com/v1/items')",
      "await require('electron').net.fetch('https://second.example.org:8443/x')",
      "await viaRequire.fetch('https://third.example.net')",
      ''
    ].join('\n'))
    expect(found.rows).toEqual([HTTPS('api.example.com', 3), HTTPS('second.example.org', 4, 8443), HTTPS('third.example.net', 5)])
    expect(found.warnings).toEqual([])
    expect(found.detection.capabilities).toMatchObject({ net: { https: { connect: ['api.example.com:443', 'second.example.org:8443', 'third.example.net:443'] } } })
  })

  it('folds a constant, a template, a sum of strings and a URL to the address', async () => {
    const found = await readSite([
      "import { net } from 'electron'",
      "const API = 'https://api.example.com'",
      "const BASE = 'https://base.example.org:9443'",
      'await net.fetch(`${API}/v1/items`)',
      "await net.fetch(BASE + '/v2')",
      "await net.fetch(new URL('/v3', 'https://url.example.net'))",
      ''
    ].join('\n'))
    expect(found.rows).toEqual([HTTPS('api.example.com', 4), HTTPS('base.example.org', 5, 9443), HTTPS('url.example.net', 6)])
    expect(found.warnings).toEqual([])
  })

  it('declares an http address as a plain connection, with port 80 where it names none', async () => {
    const found = await readSite([
      "import { net } from 'electron'",
      "await net.fetch('http://updates.example.org/check')",
      "await net.fetch('http://updates.example.org:8080/check')",
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.tcp.connect updates.example.org:80 main.js:2', 'net.tcp.connect updates.example.org:8080 main.js:3'])
    expect(found.warnings).toEqual([])
    expect(found.detection.capabilities).toMatchObject({ net: { tcp: { connect: ['updates.example.org:80', 'updates.example.org:8080'] } } })
  })

  it('says nothing of an address of the site\'s own, a file, data or a scheme the app serves itself', async () => {
    const found = await readSite([
      "import { net } from 'electron'",
      "await net.fetch('/api/items')",
      "await net.fetch('items.json')",
      "await net.fetch('file:///opt/app/static/index.html')",
      "await net.fetch('data:text/plain,hello')",
      "await net.fetch('app://bundle/main.js')",
      'await net.fetch(`/api/${Date.now()}`)',
      ''
    ].join('\n'))
    expect(found).toMatchObject({ rows: [], warnings: [] })
  })

  it('says nothing of a file address made with pathToFileURL, the way an app serves its own files', async () => {
    const found = await readSite([
      "import { net } from 'electron'",
      "import { pathToFileURL } from 'node:url'",
      "import url from 'node:url'",
      "import { join } from 'node:path'",
      "await net.fetch(pathToFileURL(join(__dirname, 'a.html')).toString())",
      "await net.fetch(url.pathToFileURL('/opt/b.html').href)",
      "await net.fetch(pathToFileURL('/opt/c.html'))",
      "await net.fetch('file://' + join(__dirname, 'd.html'))",
      ''
    ].join('\n'))
    expect(found).toMatchObject({ rows: [], warnings: [] })
  })

  it('reads what a function of the same file returns, as a fetch does', async () => {
    const found = await readSite([
      "import { net } from 'electron'",
      "const feed = () => 'https://feed.example.org/items.json'",
      "function pick (kind) { if (kind) return 'https://a.example.org/x'; return '/local' }",
      'await net.fetch(feed())',
      'await net.fetch(pick(1))',
      "const target = () => globalThis.somewhere",
      'await net.fetch(target())',
      ''
    ].join('\n'))
    expect(found.rows).toEqual([HTTPS('feed.example.org', 4), HTTPS('a.example.org', 5)])
    expect(found.warnings).toEqual(['host main.js:7'])
  })
})

describe('net.fetch to an address the code does not write', () => {
  const warned = async (main: string, config?: string) => (await detect(projectOf(siteFiles(main, {}, config)))).warnings

  it('warns at the line, naming the host as not in the code, for an address that does not fold', async () => {
    const warnings = await warned("import { net } from 'electron'\nexport const get = (url) => net.fetch(url)\nawait net.fetch(JSON.parse(localStorage.getItem('x')).address)\n")
    expect(warnings).toEqual([
      { kind: 'host', text: words.warnHost('net.https.connect', 'host:port'), file: 'main.js', line: 2 },
      { kind: 'host', text: words.warnHost('net.https.connect', 'host:port'), file: 'main.js', line: 3 }
    ])
  })

  it('warns that the address is built from parts where a template or a sum has a part that does not fold', async () => {
    const warnings = await warned([
      "import { net } from 'electron'",
      'export const a = (host) => net.fetch(`https://${host}.example.com/x`)',
      'export const b = (base) => net.fetch(`${base}/x`)',
      "export const c = (path) => net.fetch('https://api.example.com/' + path)",
      ''
    ].join('\n'))
    expect(warnings.map((one) => `${one.kind} ${String(one.line)}`)).toEqual(['built-address 2', 'built-address 3'])
  })

  it('reads the host a built address starts with, and warns of nothing', async () => {
    const found = await readSite("import { net } from 'electron'\nexport const c = (path) => net.fetch('https://api.example.com/' + path)\n")
    expect(found.rows).toEqual([HTTPS('api.example.com', 2)])
    expect(found.warnings).toEqual([])
  })

  it('leaves the warning out where orivon.json declares the host', async () => {
    const config = '{ "framework": "html", "capabilities": { "net": { "https": { "connect": ["*:443"] } } } }\n'
    expect(await warned("import { net } from 'electron'\nexport const get = (url) => net.fetch(url)\n", config)).toEqual([])
  })

  it('leaves a net member that is not fetch alone', async () => {
    const found = await readSite("import { net } from 'electron'\nnet.request('https://api.example.com/x')\nnet.isOnline()\nconst send = net.fetch\n")
    expect(found).toMatchObject({ rows: [], warnings: [] })
  })

  it('warns, for a package, that the address is built, and declares the host a package writes', async () => {
    const found = await readSite("import { get } from 'net-client'\nawait get('x')\n", {
      'node_modules/net-client/package.json': '{ "name": "net-client", "version": "1.0.0", "main": "index.js" }\n',
      'node_modules/net-client/index.js': "const { net } = require('electron')\nexports.get = (path) => net.fetch(path)\nexports.home = () => net.fetch('https://pkg.example.org/')\n"
    })
    expect(found.rows).toEqual(['net.https.connect pkg.example.org:443 node_modules/net-client/index.js:3'])
    expect(found.warnings).toEqual(['built-address node_modules/net-client/index.js:2'])
  })
})

describe('the fetch of a session', () => {
  it('reads session.defaultSession and each session fromPartition and fromPath answer', async () => {
    const found = await readSite([
      "import { session } from 'electron'",
      "await session.defaultSession.fetch('https://a.example.com/')",
      "await session.fromPartition('persist:store').fetch('https://b.example.com/')",
      "await session.fromPath('/tmp/profile').fetch('https://c.example.com/')",
      "const { defaultSession } = session",
      "await defaultSession.fetch('https://d.example.com/')",
      "await require('electron').session.fromPartition('x').fetch('https://e.example.com/')",
      ''
    ].join('\n'))
    expect(found.rows).toEqual([HTTPS('a.example.com', 2), HTTPS('b.example.com', 3), HTTPS('c.example.com', 4), HTTPS('d.example.com', 6), HTTPS('e.example.com', 7)])
    expect(found.warnings).toEqual([])
  })

  it('follows a session through a name and through a property of a class', async () => {
    const found = await readSite([
      "import { session } from 'electron'",
      "const partition = session.fromPartition('persist:feeds')",
      "await partition.fetch('https://feeds.example.com/')",
      'class Client {',
      "  constructor () { this.session = session.fromPartition('persist:client') }",
      "  load () { return this.session.fetch('https://client.example.com/', { credentials: 'omit' }) }",
      '}',
      ''
    ].join('\n'))
    expect(found.rows).toEqual([HTTPS('feeds.example.com', 3), HTTPS('client.example.com', 6)])
    expect(found.warnings).toEqual([])
  })

  it('reads the session of a window\'s web contents, reached from the window or from the contents', async () => {
    const found = await readSite([
      "import { BrowserWindow, webContents } from 'electron'",
      'const win = new BrowserWindow({})',
      "await win.webContents.session.fetch('https://win.example.com/')",
      'const { webContents: contents } = win',
      "await contents.session.fetch('https://contents.example.com/')",
      'const wc = win.webContents',
      "await wc.session.fetch('https://held.example.com/')",
      "await BrowserWindow.getFocusedWindow().webContents.session.fetch('https://focused.example.com/')",
      "await webContents.getFocusedWebContents().session.fetch('https://other.example.com/')",
      "await new BrowserWindow({ show: false }).webContents.session.fetch('https://inline.example.com/')",
      'class Shell {',
      '  constructor () { this.window = new BrowserWindow({}) }',
      "  load () { return this.window.webContents.session.fetch('https://shell.example.com/') }",
      '}',
      ''
    ].join('\n'))
    expect(found.rows).toEqual([
      HTTPS('win.example.com', 3), HTTPS('contents.example.com', 5), HTTPS('held.example.com', 7), HTTPS('focused.example.com', 8),
      HTTPS('other.example.com', 9), HTTPS('inline.example.com', 10), HTTPS('shell.example.com', 13)
    ])
    expect(found.warnings).toEqual([])
  })

  it('reads an address as net.fetch does: an http address is a plain connection, an unreadable one a warning, one of the site\'s own nothing', async () => {
    const found = await readSite([
      "import { session } from 'electron'",
      "const ses = session.fromPartition('x')",
      "await ses.fetch('http://plain.example.org:8081/')",
      "await ses.fetch('/api/items')",
      'export const get = (url) => ses.fetch(url)',
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.tcp.connect plain.example.org:8081 main.js:3'])
    expect(found.warnings).toEqual(['host main.js:5'])
  })

  it('does not read a session passed in, an object with a fetch of its own, or a member that is not fetch', async () => {
    const found = await readSite([
      "import { session, BrowserWindow } from 'electron'",
      "export const load = (ses) => ses.fetch('https://param.example.com/')",
      "const api = { fetch: (address) => address }",
      "api.fetch('https://own.example.com/')",
      "await session.fromPartition('x').cookies.get({})",
      "new BrowserWindow({}).webContents.send('x')",
      "new BrowserWindow({}).loadURL('https://page.example.com/')",
      "await session.fromPartition('x').clearCache()",
      ''
    ].join('\n'))
    expect(found).toMatchObject({ rows: [], warnings: [] })
  })
})

describe('a window the scan follows only to its session', () => {
  it('still follows a server that a property of the window holds', async () => {
    const found = await readSite([
      "import { BrowserWindow } from 'electron'",
      "import net from 'node:net'",
      'const win = new BrowserWindow({})',
      'win.server = net.createServer()',
      "win.server.listen(8080, '127.0.0.1')",
      "win.webContents.server = net.createServer()",
      "win.webContents.server.listen(9090, '127.0.0.1')",
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.tcp.listen.local 8080 main.js:5', 'net.tcp.listen.local 9090 main.js:7'])
  })
})

describe('what the scan names of a session and a window', () => {
  const uses = (text: string): string[] => scanSource(text, 'main.js').uses.filter((use) => use.member !== null).map((use) => use.member ?? '')

  it('names a member of a session fromPartition answers as it names the default session\'s, under session', () => {
    expect(uses("import { session } from 'electron'\nsession.fromPartition('x').setProxy({})\n")).toEqual(['session.fromPartition', 'session.setProxy'])
    expect(uses("import { session } from 'electron'\nsession.defaultSession.setProxy({})\n")).toEqual(['session.defaultSession.setProxy'])
  })

  it('names nothing of a window or its web contents, which the table has no row for, until it is the session', () => {
    expect(uses("import { BrowserWindow } from 'electron'\nconst win = new BrowserWindow({})\nwin.loadURL('x')\nwin.webContents.send('a')\nwin.webContents.session.setProxy({})\n"))
      .toEqual(['BrowserWindow', 'session.setProxy'])
  })
})
