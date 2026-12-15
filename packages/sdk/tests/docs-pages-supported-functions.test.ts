// docs/build/supported-functions.mdx and the table it shows, `NodeSupport/data.js`, held to the SDK and the shim it builds against:
// the table is the shim's `support.json`, the report names its members at its levels, `node:` is the same module, and a site that
// imports `electron` reads as Electron unless `orivon.json` says it should not.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { atPath, brokenLinks, lineOf, pageLevelsOf, shimAliases, shimSupport, supportData, tableFromData, tableMismatches, withShim } from './docs-pages-checks.ts'
import { electronSite } from './docs-pages-fixtures.ts'
import { expectDefaultThenFull } from './docs-pages-report.ts'
import { bootConfigOf, detected, fails, holds, pageOf, plainSite, runCli, treeOf, writeFolder } from './docs-pages-support.ts'
import { supportReport } from '../src/report/support.ts'
import type { Use } from '../src/detect/types.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('supported-functions')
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
      const lines = supportReport([use(module.name, member)], table)
      expect(lines.some((line) => line.includes(`${mark} ${level}`) && line.includes(`${module.name}.${member}`))).toBe(true)
    })
  }

  holds(`${title} the report lists your own code in full and every function that does not work at all, and counts the rest of each package in one line: \`--full\` lists every function`, () => expectDefaultThenFull('ws: 4 functions work slightly differently'))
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
    expect(absent.length).toBeGreaterThan(0)
    expect(absent.filter((name) => !says.has(name))).toEqual([])
  }))
})

describe('what holds for Electron', () => {
  holds(`${where(/^- \*\*A name is written as it reads/)} electron.app.getPath is the member getPath of the module electron.app`, async () => {
    expect(await pageLevelsOf('electron.app.getPath')).toEqual(['different'])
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

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})
