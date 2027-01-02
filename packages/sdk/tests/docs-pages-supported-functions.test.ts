// docs/build/supported-functions.mdx and the table it shows, `NodeSupport/data.js`, held to the SDK and the shim it builds against:
// the table is the shim's `support.json`, the report names its members at its levels, `node:` is the same module, and a site that
// imports `electron` reads as Electron unless `orivon.json` says it should not.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { atPath, brokenLinks, levelsOf, lineOf, pageLevelsOf, shimAliases, shimSupport, sourceOf, supportData, tableFromData, tableMismatches, withShim } from './docs-pages-checks.ts'
import { electronSite } from './docs-pages-fixtures.ts'
import { expectDefaultThenFull, REPORT_ROW_MS } from './docs-pages-report.ts'
import { IPC_BUS, Point, busOf, platformObject, shimRowsOf, shimSays, withShimSource } from './docs-pages-shim.ts'
import { bootConfigOf, detected, fails, holds, pageOf, plainSite, rowAt, runCli, treeOf, writeFolder } from './docs-pages-support.ts'
import { supportReport } from '../src/report/support.ts'
import type { Use } from '../src/detect/types.ts'

// A build here takes a minute where the computer is busy or slow: the limit only catches a hang.
vi.setConfig({ testTimeout: 300_000 })

const page = await pageOf('supported-functions')
const web3sites = await pageOf('web3sites')
const where = (needle: RegExp): string => lineOf(page.name, needle)
const DATA = 'src/components/NodeSupport/data.js'
const use = (module: string, member: string): Use => ({ module, member, args: [], file: 'main.js', line: 3, column: 1, own: true, package: null, role: 'page' })
const builtBoot = async (files: Record<string, string>): Promise<Record<string, unknown>> => {
  const dir = writeFolder(files)
  await runCli(dir, ['build'])
  return bootConfigOf(Object.fromEntries(Object.entries(treeOf(dir)).filter(([path]) => path.startsWith('dist-orivon/')).map(([path, text]) => [path.slice('dist-orivon/'.length), text])))
}

describe('the table of functions', () => {
  const title = where(/^Every function of Node 24/)

  holds(`${title} follows Node 24 and Electron 44, as the page says`, async () => {
    const data = await supportData()
    expect(data.node).toMatch(/^24\./)
    expect(data.electron).toBe('44')
  })

  holds(`${DATA} has the five levels of the SDK's support table, with unsupported written none`, async () => {
    const levels = /export type SupportLevel = (.*)/.exec(readFileSync(join(REPO_ROOT, 'packages/sdk/src/report/support-table.ts'), 'utf8'))?.[1]?.match(/'(\w+)'/g)?.map((word) => word.replace(/'/g, ''))
    expect((await supportData()).statuses.map((status) => (status.key === 'none' ? 'unsupported' : status.key))).toEqual(levels)
  })

  holds(`${title} the shim's support.json follows the same Node and Electron`, withShim('support.json', async () => {
    const data = await supportData()
    expect(shimSupport().node).toBe(data.node)
    expect(shimSupport().electron).toBe(data.electron)
  }))

  holds(`${DATA} every member of the table has, in the shim's support.json, the level the table gives it, and the shim has no other`, withShim('support.json', async () => {
    expect(await tableMismatches()).toEqual([])
  }))

  for (const [level, mark] of [['unsupported', '✕'], ['partial', '◐'], ['different', '≠'], ['security', '!']] as const) {
    holds(`${title} \`start\` and \`build\` check a use against the table: a ${level} member is reported with ${mark}`, async () => {
      const table = await tableFromData()
      const module = table.modules.find((entry) => entry.runtime === 'node' && entry.rows.some((row) => row.level === level))
      const member = module?.rows.find((row) => row.level === level)?.members[0]
      if (module === undefined || member === undefined) throw new Error(`the table has no ${level} member`)
      const lines = supportReport([use(module.name, member)], table, { full: true })
      expect(lines.some((line) => line.includes(`${mark} ${level}`) && line.includes(`${module.name}.${member}`))).toBe(true)
    })
  }

  holds(`${DATA} shell.trashItem loses something: it moves the file or folder to a trash in the site's private folder, not the person's, a file of a picked folder included, and rejects what it cannot delete there; the table, the shim's support.json and the report say so`, withShim('support.json', async () => {
    expect(await pageLevelsOf('electron.shell.trashItem')).toEqual(['partial'])
    const note = shimRowsOf('electron.shell', 'trashItem')[0]
    expect([note?.level, note?.report]).toEqual(['partial', "moves to the site's own trash, not the computer's"])
    for (const phrase of ["Moves the file or folder to a trash in the site's private folder", "the person's own trash is not reached", 'A file or folder of a picked folder is copied there', 'It rejects, leaving the original: a file picked by itself and a picked folder itself', 'a path with nothing there, one outside the site\'s files and a folder that holds the trash']) expect(note?.note, phrase).toContain(phrase)
    const lines = supportReport([use('electron', 'shell.trashItem')], await tableFromData(), { full: true })
    expect(lines.some((line) => line.includes('◐ partial') && line.includes('electron.shell.trashItem')), lines.join(' | ')).toBe(true)
  }))

  fails(`${title} the report lists your own code in full and every function that does not work at all, and counts the rest of each package in one line: \`--full\` lists every function`, () => expectDefaultThenFull('ws: 4 functions work slightly differently'), REPORT_ROW_MS)
})

describe('what holds for every function', () => {
  const same = where(/^- \*\*The `node:` form/)

  holds(`${same} \`node:fs\` and \`fs\` have the same support: every Node module of the table answers to both names`, withShim('aliases', async () => {
    const { modules } = shimAliases()
    const names = (await supportData()).nodeModules.map((module) => module.name)
    const wanting = names.filter((name) => (name.startsWith('node:') ? modules[name] === undefined : modules[name] === undefined || modules[`node:${name}`] !== modules[name]))
    expect(wanting).toEqual([])
  }))

  holds(`${where(/^- \*\*A missing function fails by name/)} the few that read undefined are the ones the table says: each member the shim leaves out is in a row of the table whose note says it reads undefined`, withShim('support.json', async () => {
    const data = await supportData()
    const says = new Set(
      [...data.nodeModules, ...data.electronModules].flatMap((module) => module.rows.filter((row) => /\breads? `undefined`/i.test(row.note)).flatMap((row) => row.names.map((name) => `${module.name}.${name}`)))
    )
    const absent = shimSupport().modules.flatMap((module) => module.rows.filter((row) => row.absent === true).flatMap((row) => row.members.map((name) => `${module.name}.${name}`)))
    expect(absent.filter((name) => !says.has(name))).toEqual([])
  }))
})

describe('what holds for Electron', () => {
  holds(`${where(/^- \*\*A name is written as it reads/)} electron.app.getPath is the member getPath of the module electron.app`, async () => {
    expect(await pageLevelsOf('electron.app.getPath')).toEqual(['partial'])
  })

  holds(`${where(/^- \*\*An export works in part/)} an export that works in part has a module of its own under electron, and one that works not at all is one line of the bare module`, async () => {
    const data = await supportData()
    const bare = data.electronModules.find((module) => module.name === 'electron')
    const own = data.electronModules.filter((module) => module.name !== 'electron')
    expect(bare).toBeDefined()
    expect(own.filter((module) => module.rows.every((row) => row.status === 'none')).map((module) => module.name)).toEqual([])
    const none = new Set(bare?.rows.filter((row) => row.status === 'none').flatMap((row) => row.names.map((name) => `electron.${name}`)))
    expect(none.size).toBeGreaterThan(0)
    expect(own.filter((module) => none.has(module.name)).map((module) => module.name)).toEqual([])
  })

  // The table makes a module of its own, under `electron`, of every export whose functions the shim's `support.json` names and one of which works,
  // at any level; an export none of whose functions works is a name in one line of the bare `electron` module (the row above holds that half).
  // `ipcMain` works in full and is a module of its own.
  const full = /`(electron\.\w+)` works in full and is one/.exec(sourceOf('supported-functions'))?.[1]
  holds(`${where(/^- \*\*An export works in part, in full or not at all/)} an export whose functions the table names is a module of its own under electron, whatever their level: ${full ?? 'the page names no export'} works in full and is one, and so is every export of the shim's table with a working function`, withShim('support.json', async () => {
    expect(full, 'the page names an export that works in full and is a module of its own').toBeDefined()
    const data = await supportData()
    const own = data.electronModules.find((module) => module.name === full)
    expect(own?.rows.map((row) => row.status), `${full} in the page's table`).toEqual(expect.arrayContaining(['full']))
    expect(own?.rows.every((row) => row.status === 'full')).toBe(true)
    expect(shimSupport().modules.find((module) => module.name === full)?.rows.every((row) => row.level === 'full'), `${full} in the shim's table`).toBe(true)
    const working = shimSupport().modules.filter((module) => module.name.startsWith('electron.') && module.rows.some((row) => row.level !== 'unsupported')).map((module) => module.name)
    expect(working.length).toBeGreaterThan(0)
    expect(working.filter((name) => !data.electronModules.some((module) => module.name === name))).toEqual([])
  }))

  holds(`${where(/^- \*\*`@electron\/remote` is the same module/)} @electron/remote is the same module as electron`, withShim('aliases', () => {
    const { modules } = shimAliases()
    expect(modules['@electron/remote']).toBeDefined()
    expect(modules['@electron/remote']).toBe(modules['electron'])
  }))

  holds(`${where(/^- \*\*`net\.fetch` is the main process's network/)} orivon-sdk declares the host of an address written in your code, for net.fetch and for the fetch of the default session, of a partition and of a window's session, and none for an address of the Web3site's own`, async () => {
    const found = await detected(plainSite([
      "import { net, session, BrowserWindow } from 'electron'",
      "await net.fetch('https://api.example.com/v1')",
      "await session.defaultSession.fetch('https://default.example.com/')",
      "await session.fromPartition('persist:feeds').fetch('https://feeds.example.com/')",
      "await new BrowserWindow({}).webContents.session.fetch('https://window.example.com/')",
      "await net.fetch('/api/items')",
      ''
    ].join('\n')))
    expect(found.capabilities).toEqual(atPath('net.https.connect', ['api.example.com:443', 'default.example.com:443', 'feeds.example.com:443', 'window.example.com:443']))
    expect(found.warnings).toEqual([])
  })

  const reads = where(/^- \*\*A site that imports `electron`/)
  holds(`${reads} a site that imports electron reads as Electron, with the version this table follows when the project installs none`, withShim('electron/boot', async () => {
    const config = await builtBoot(electronSite())
    expect(config['identity']).toMatchObject({ identify: true, electron: expect.stringMatching(/^44(\.|$)/) })
  }))

  holds(`${reads} the version is the one of the electron the project installs`, withShim('electron/boot', async () => {
    const config = await builtBoot(electronSite({ 'node_modules/electron/package.json': '{ "name": "electron", "version": "41.2.0" }\n' }))
    expect(config['identity']).toMatchObject({ electron: '41.2.0' })
  }))

  holds(`${where(/^- \*\*`identifyAsElectron: false`/)} identifyAsElectron false in orivon.json turns that off`, withShim('electron/boot', async () => {
    const config = await builtBoot(electronSite({ 'orivon.json': JSON.stringify({ identifyAsElectron: false, electron: { main: 'main.js', preload: 'preload.js', page: 'dist/index.html', build: 'node build.js' } }) }))
    expect(config['identity']).toMatchObject({ identify: false })
  }))
})

describe('what holds for Electron, as the shim keeps it', () => {
  const names = where(/^- \*\*A name is written as it reads/)
  holds(`${names} a member of an object the module makes is written under the module too: electron.BrowserWindow.loadURL, electron.webContents.send and electron.session.setProxy are members of the table's modules, in the page's table and in the shim's support.json`, withShim('support.json', async () => {
    for (const name of ['electron.BrowserWindow.loadURL', 'electron.webContents.send', 'electron.session.setProxy']) {
      expect(await pageLevelsOf(name), `${name} in the page's table`).not.toEqual([])
      expect(levelsOf(name, shimSupport().modules), `${name} in the shim's table`).not.toEqual([])
    }
  }))

  const both = where(/^- \*\*One page does both jobs/)
  const notCloned = /throws `([^`]+)` at the send/.exec(sourceOf('supported-functions'))?.[1] ?? 'the page says no error'
  holds(`${both} ipcMain and ipcRenderer are the same page, so a handler answers its caller directly: in the shim's IPC bus ipcRenderer.invoke gets what ipcMain.handle answers, and every row of electron.ipcMain is full in its support.json`, withShimSource(IPC_BUS, async (support) => {
    const { tasks, bus, tab } = busOf(support)
    bus.ipcMain.handle('ask', () => 'answer')
    const asked = tab.ipcRenderer.invoke('ask')
    await tasks.drain()
    expect(await asked).toBe('answer')
    const rows = shimSupport().modules.find((module) => module.name === 'electron.ipcMain')?.rows ?? []
    expect(rows.map((row) => row.level).filter((level) => level !== 'full')).toEqual([])
  }))

  holds(`${both} what they send is copied as Electron's IPC copies it: an instance of a class arrives as a plain object of its own data, a Buffer as a Uint8Array (the shim's IPC bus, driven as its own tests drive it)`, withShimSource(IPC_BUS, async (support) => {
    const { tasks, bus, tab } = busOf(support)
    let heard: unknown[] = []
    bus.ipcMain.on('send', (_event, ...args) => { heard = args })
    const point = new Point()
    tab.ipcRenderer.send('send', point, Buffer.from('ab'))
    await tasks.drain()
    const [copy, bytes] = heard as [Record<string, unknown>, Uint8Array]
    expect(copy).not.toBe(point)
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype)
    expect(copy).toEqual({ x: 1, y: 2 })
    expect('norm' in copy).toBe(false)
    expect(Object.getPrototypeOf(bytes)).toBe(Uint8Array.prototype)
    expect(Array.from(bytes)).toEqual([97, 98])
  }))

  for (const [what, make] of [['a function', () => () => undefined], ['a promise', () => Promise.resolve(1)], ['an object of the platform, as a DOM node is to main', platformObject]] as const) {
    holds(`${both} ${what} throws ${notCloned} at the send, and nothing of the message is delivered (the shim's IPC bus)`, withShimSource(IPC_BUS, async (support) => {
      const { tasks, bus, tab } = busOf(support)
      const heard: unknown[] = []
      bus.ipcMain.on('send', (_event, ...args) => { heard.push(args) })
      expect(() => { tab.ipcRenderer.send('send', 1, make()) }).toThrow(notCloned)
      await tasks.drain()
      expect(heard).toEqual([])
    }))
  }

  // What main sends is copied by the same algorithm, and what it cannot copy throws Electron's other message (`src/shim-electron/ipc-copy.ts`,
  // NOT_SERIALIZED): the page names both, the page's own and main's.
  const notSerialized = /What main sends with `webContents\.send` or `event\.reply` throws `([^`]+)`/.exec(sourceOf('supported-functions'))?.[1] ?? 'the page says no message for what main sends'
  for (const [what, make] of [['a function', () => () => undefined], ['a promise', () => Promise.resolve(1)], ['an object of the platform, as a DOM node is', platformObject]] as const) {
    holds(`${both} what main sends obeys the same copy: webContents.send and event.reply of ${what} throw ${notSerialized} at the send, as the page says`, withShimSource(IPC_BUS, async (support) => {
      const { tasks, bus, tab } = busOf(support)
      let replied: unknown
      bus.ipcMain.on('ask', (event) => { try { (event as { reply: (channel: string, ...args: unknown[]) => void }).reply('answer', make()) } catch (error) { replied = error } })
      expect(() => { tab.send('x', make()) }).toThrow(notSerialized)
      tab.ipcRenderer.send('ask')
      await tasks.drain()
      expect((replied as Error | undefined)?.message).toBe(notSerialized)
    }))
  }

  holds(`${both} the copy is written in the shim's support.json: ipcMain.handle says what arrives and what throws, ipcRenderer.send and webContents.send say their arguments are copied`, shimSays('electron.ipcMain', 'handle', 'full', ["an instance of a class arrives as a plain object of its own data, a `Buffer` as a `Uint8Array`", `throws \`${notCloned}\` at the send`]))

  const tab = where(/^- \*\*The tab is the window/)
  holds(`${tab} the first BrowserWindow is the tab, and a later one is painted inside it with a page orivon.json lists: the shim's support.json row of BrowserWindow says so`, shimSays('electron', 'BrowserWindow', 'partial', ['The first window constructed is the tab', 'A later window is painted inside the tab', 'a window made during a click or a key press', 'at least 360 by 240, is a window of the system instead', 'The browser first asks the person']))

  holds(`${tab} a menu bar, a tray icon and a scheme served with protocol.handle are fitted to a tab: the support.json rows say a menu is a bar over the page, a tray listener is never called, and protocol.handle answers at the site's origin`, withShim('support.json', () => {
    expect(shimRowsOf('electron.Menu', 'setApplicationMenu')[0]?.note).toContain('has a bar over the top of the page')
    expect(shimRowsOf('electron.Tray', 'on')[0]?.note).toContain('never called')
    const handle = shimRowsOf('electron.protocol', 'handle')[0]
    expect([handle?.level, handle?.report]).toEqual(['partial', "a page of the app's scheme has the site's origin"])
  }))

  const view = where(/^- \*\*A `WebContentsView` is a frame of the tab, not a page of its own/)
  holds(`${view} a WebContentsView is a frame of the tab, not a page of its own, which loads a page orivon.json lists, about:blank or a data: page that main scripts with executeJavaScript, and whose requests go out in the view's session through the shim's http or https, where the host needs the network permission (the shim's support.json row)`, shimSays('electron', 'WebContentsView', 'partial', [
    'A page in a frame of the tab, not a page of its own', 'a page `orivon.json` lists', '`about:blank`', 'a `data:` address of HTML', 'which main scripts with `executeJavaScript`',
    "through the shim's `http` or `https` in the view's session", 'the host needs the network permission'
  ]))

  holds(`${view} a data: page has an origin of its own, and baseURLForDataURL: it sets the page's <base> and the Origin its requests carry; those requests carry no Referer or Sec-Fetch-* header, and of webPreferences the view reads session, partition and webSecurity (the shim's support.json rows of WebContentsView and webContents.loadURL)`, withShim('support.json', () => {
    const note = shimRowsOf('electron', 'WebContentsView')[0]?.note
    for (const phrase of [
      'A `data:` page has an origin of its own', "`baseURLForDataURL` gives it a `<base>` and the origin its requests are sent as",
      'no `Referer`, `Sec-Fetch-*`, `Accept-Language` or client hints unless a hook adds them', 'Of `webPreferences` only `session`, `partition`, `webSecurity`, `offscreen`'
    ]) expect(note, phrase).toContain(phrase)
    expect(shimRowsOf('electron.webContents', 'loadURL')[0]?.note).toContain('A page of a `data:` address has an origin of its own, as in Electron')
  }))

  holds(`${view} the view is drawn over the tab while it is in a window's contentView, and a page of another site is a webview, refused unless web.embed lists it (the shim's support.json rows of WebContentsView and BrowserWindow.contentView)`, withShim('support.json', () => {
    expect(shimRowsOf('electron', 'WebContentsView')[0]?.note).toContain('else it is refused with an error that names the line to add')
    expect(shimRowsOf('electron', 'WebContentsView')[0]?.report).toBe('a frame, or a webview for another site; data: pages apart')
    const contentView = shimRowsOf('electron.BrowserWindow', 'contentView')[0]
    expect([contentView?.level, contentView?.note]).toEqual(['different', expect.stringContaining("drawn over that window's page")])
    expect(contentView?.note).toContain('`contentView` of a window on screen')
  }))

  const security = where(/^- \*\*`webSecurity: false` lets a page read other sites/)
  holds(`${security} in a window opened with webSecurity false the page's fetch and its asynchronous XMLHttpRequest reach another origin through the shim's http or https, with the host's network permission and the window's session cookies, never the person's, through its webRequest hooks (the shim's support.json row of BrowserWindow)`, shimSays('electron', 'BrowserWindow', 'partial', [
    "With `webSecurity: false` the window's page reads other sites' answers, as in Electron", "its `fetch`, and its asynchronous `XMLHttpRequest`", "through the shim's `http` or `https`",
    'which needs the network permission of the host', "the cookies of the window's session, never the person's", 'through its `webRequest` hooks'
  ]))

  holds(`${security} a view made with webSecurity false reads another origin without the cross-site rule, and the session's webRequest hooks are called for the fetch and the XMLHttpRequest of a window opened with it (the shim's support.json rows of WebContentsView and session.webRequest)`, withShim('support.json', () => {
    expect(shimRowsOf('electron', 'WebContentsView')[0]?.note).toContain('an answer of another origin is read only where CORS allows that origin')
    expect(shimRowsOf('electron', 'WebContentsView')[0]?.note).toContain('unless the view was made with `webSecurity: false`')
    for (const member of ['webRequest.onBeforeRequest', 'webRequest.onBeforeSendHeaders', 'webRequest.onHeadersReceived']) {
      expect(shimRowsOf('electron.session', member)[0]?.note, member).toContain("the pages' `fetch` and `XMLHttpRequest`")
    }
    expect(shimRowsOf('electron.session', 'cookies.get')[0]?.note).toContain('never the person\'s browser cookies')
  }))

  const remote = where(/^- \*\*`@electron\/remote` is the same module/)
  holds(`${remote} in a hidden window, data main answers is copied into the window, and a function or another object is a stand-in that calls the main process (the shim's support.json row of remote)`, shimSays('electron', 'remote', 'different', [
    'In the page of a hidden window', 'every value of main\'s arrives as the page\'s own', 'data copied, and a function or another object a stand-in whose calls reach main\'s'
  ]))

  const network = where(/^- \*\*`net\.fetch` is the main process's network/)
  holds(`${network} net.fetch and a session's fetch reach another site through the shim's http or https without the cross-site rule, with the host's network permission, the session's cookies and webRequest hooks and never the person's cookies, and an address of the site's own is the page's own fetch (the shim's support.json rows of net.fetch and session.fetch)`, withShim('support.json', () => {
    const net = shimRowsOf('electron.net', 'fetch')[0]
    expect([net?.level, net?.note]).toEqual(['partial', expect.stringContaining("goes through the shim's `http` or `https`")])
    for (const phrase of ['with no cross-site rule', "over the site's network permission", "with the session's cookies, `webRequest` listeners and user agent", "One to the site's own origin is the page's own `fetch`"]) expect(net?.note, phrase).toContain(phrase)
    const session = shimRowsOf('electron.session', 'fetch')[0]
    expect([session?.level, session?.note]).toEqual(['partial', expect.stringContaining("Main's network in the session, as `net.fetch` is in the default session")])
  }))

  const chrome = where(/^- \*\*Servers still see Chrome/)
  holds(`${chrome} the User-Agent the browser sends carries no Electron token, and setUserAgent changes it only for the requests the session sends itself: its fetch to another site and each request of a window in it without web security and of a view's about:blank or data: page in it (the shim's support.json rows of session.setUserAgent and webContents.getUserAgent)`, withShim('support.json', () => {
    const set = shimRowsOf('electron.session', 'setUserAgent')[0]
    expect(set?.note).toContain("A request the shim sends in the session (its `fetch` to another origin, the page of a window in it without web security) carries the one `setUserAgent` was given; before it, and on every other request, the browser's own leaves")
    expect(set?.note).toContain("A view's `about:blank` or `data:` page in it is among those requests, to any origin but the one its `location` reads")
    expect(shimRowsOf('electron.webContents', 'getUserAgent')[0]?.note).toContain("requests leave with the browser's own user agent")
    expect(shimRowsOf('electron.net', 'fetch')[0]?.note).toContain('listeners and user agent')
  }))
})

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})

describe('what the levels of the report say a function does', () => {
  const levels = web3sites.tables.find((table) => table.header[0] === 'Level')
  if (levels === undefined) throw new Error('web3sites.mdx has no table headed Level')
  /** The line and the words, without their code marks, of a level in the page's list of levels. */
  const meaningOf = (level: string): { place: string, text: string } => {
    const index = levels.rows.findIndex((row) => row[0] === level)
    if (index === -1) throw new Error(`web3sites.mdx has no level ${level}`)
    return { place: rowAt(levels, index), text: (levels.rows[index]?.[1] ?? '').replace(/`/g, '') }
  }
  const unsupported = meaningOf('Unsupported')
  const partial = meaningOf('Partial')
  const different = meaningOf('Different')
  const LEGEND = new Map([['Unsupported', 'none'], ['Partial', 'partial'], ['Different', 'different']])

  holds(`${DATA} the legend above the table says of Unsupported, Partial and Different what the page's list of levels says (${unsupported.place}, ${partial.place}, ${different.place}): a function that is missing throws an error that names it, rejects with one, or reads undefined, a partial one works and loses something, and a different one loses nothing`, async () => {
    const { statuses } = await supportData()
    for (const [level, key] of LEGEND) {
      const means = statuses.find((status) => status.key === key)?.means
      expect(means, `the legend of ${level}`).toBeDefined()
      expect(meaningOf(level).text.toLowerCase(), level).toContain((means ?? '').replace(/\.$/, '').toLowerCase())
    }
  })

  holds(`${unsupported.place} Unsupported is a function that throws an error that names it, rejects with one, or reads undefined: every unsupported row of the shim's table is a Node function it leaves out (reads undefined) or one it keeps as a stub, or an Electron call that throws or rejects, and each way the shim still has is in it`, withShim('support.json', () => {
    expect(unsupported.text).toContain('throws an error that names it, rejects with one, or reads undefined')
    const rows = shimSupport().modules.flatMap((module) => module.rows.filter((row) => row.level === 'unsupported').map((row) => ({ module, row })))
    const outcome = ({ module, row }: (typeof rows)[number]): string => (row.absent === true ? 'reads undefined' : module.runtime === 'node' ? 'throws' : (row.behaviour ?? 'no behaviour'))
    expect([...new Set(rows.map(outcome))].sort()).toEqual(['rejects', 'throws'])
  }))

  holds(`${partial.place} Partial works and loses something, and a few throw: process.exit emits exit and then throws, new ChildProcess() and ipcRenderer.sendSync with no listener throw too, each a row of the shim's table that says so, and the report prints process.exit as partial with its words`, withShim('support.json', async () => {
    expect(partial.text).toContain('Works, and you lose something: the line says what. A few throw, as process.exit does after emitting exit')
    const throwing = [['process', 'exit', 'partial'], ['child_process', 'ChildProcess', 'partial'], ['electron.ipcRenderer', 'sendSync', 'different']] as const
    for (const [module, member, level] of throwing) {
      const rows = shimRowsOf(module, member)
      expect(rows.map((row) => row.level), `${module}.${member}`).toEqual([level])
      expect(rows[0]?.report, `${module}.${member}`).toMatch(/\bthrows\b/)
    }
    const lines = supportReport([use('process', 'exit')], await tableFromData(), { full: true })
    expect(lines.some((line) => line.includes('◐ partial') && line.includes('process.exit') && line.includes('emits') && line.includes('throws')), lines.join(' | ')).toBe(true)
  }))
})
