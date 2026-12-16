// The Permissions block `start` and `build` print: the rows of what the manifest holds, detection's merged with orivon.json's.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { siteReport } from '../src/commands/site-report.ts'
import { detect } from '../src/detect/index.ts'
import { byPlace } from '../src/detect/permissions.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import type { Detection, PermissionRow } from '../src/detect/types.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { manifestRows } from '../src/manifest/rows.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** The project of a new folder holding `files`, `orivon.json` among them. */
function projectOf (files: Readonly<Record<string, string>>): Project {
  const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-rows-'))
  folders.push(folder)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(folder, name, '..'), { recursive: true })
    writeFileSync(join(folder, name), text)
  }
  const loaded = loadProject(folder)
  expect(loaded.findings).toEqual([])
  return loaded.project as Project
}

const row = (permission: string, value: string | null, line: number, reads = 'what the person reads'): PermissionRow => ({ permission, value, reads, file: 'src/App.tsx', line })
const detection = (capabilities: Detection['capabilities'], rows: PermissionRow[]): Detection => ({ uses: [], rows, capabilities, warnings: [] })

/** Each row as `<permission> <value> <file>:<line>`, in the block's order. */
const placed = (project: Project, detected: Detection): string[] =>
  manifestRows(project, detected).sort(byPlace).map((one) => `${one.permission}${one.value === null ? '' : ` ${one.value}`} ${one.file}:${String(one.line)}`)

/** The page's example: a script that keeps a file, connects to a server and runs one. */
const SCRIPT = "import net from 'node:net'\nimport fs from 'node:fs'\nimport http from 'node:http'\nfs.existsSync('a')\nnet.connect(6667, 'irc.libera.chat')\nhttp.createServer(() => undefined).listen(8080, '127.0.0.1')\n"
const SITE = { 'index.html': '<!doctype html>\n<html><body><script type="module" src="./main.js"></script></body></html>\n', 'main.js': SCRIPT }
/** The block of the Web3sites page's "Add permissions yourself". */
const ADDED = '{\n  "capabilities": {\n    "net": {\n      "tcp": { "connect": ["*:6697"] }\n    },\n    "fs": { "quotaBytes": 1073741824 }\n  }\n}\n'

describe('the Permissions block', () => {
  it('prints what detection found, as it found it, where orivon.json writes no capabilities', async () => {
    const project = projectOf({ ...SITE, 'orivon.json': '{ "framework": "html" }\n' })
    const detected = await detect(project)
    expect(manifestRows(project, detected)).toEqual(detected.rows)
    expect(siteReport(project, detected).slice(0, 4)).toEqual([
      'Permissions',
      '  fs                                     keep files in a private folder      main.js:2',
      '  net.tcp.connect irc.libera.chat:6667   connect to this server              main.js:5',
      '  net.tcp.listen.local 8080              accept connections on this device   main.js:6'
    ])
  })

  it('prints what the manifest holds where the file writes beside what detection found: the file\'s entries at their lines of orivon.json, detection\'s at the line of the code, and the file\'s value where both write a value', async () => {
    const project = projectOf({ ...SITE, 'orivon.json': ADDED })
    const detected = await detect(project)
    expect(siteReport(project, detected).slice(0, 5)).toEqual([
      'Permissions',
      '  net.tcp.connect irc.libera.chat:6667   connect to this server                                  main.js:5',
      '  net.tcp.listen.local 8080              accept connections on this device                       main.js:6',
      '  net.tcp.connect *:6697                 connect to this server                                  orivon.json:4',
      '  fs.quotaBytes 1073741824               keep files in a private folder, up to this many bytes   orivon.json:6'
    ])
    expect(composeManifest(project, detected).manifest.capabilities).toEqual({ net: { tcp: { connect: ['*:6697', 'irc.libera.chat:6667'], listen: { local: ['8080'] } } }, fs: { quotaBytes: 1073741824 } })
    // docs/site-start.md shows that row with its middle cut: its first and last cells are the block's.
    const shown = /\(`(\S+ \S+) \.\.\. (orivon\.json:\d+)`\)/.exec(readFileSync(join(REPO_ROOT, 'docs/site-start.md'), 'utf8'))
    expect(shown?.slice(1)).toEqual(['fs.quotaBytes 1073741824', 'orivon.json:6'])
  })

  it('prints a row of detection at the line of the code unless a list of the file already names its entry, and then the file\'s', async () => {
    const covering = ADDED.replace('"*:6697"', '"*:6667"')
    const project = projectOf({ ...SITE, 'orivon.json': covering })
    const detected = await detect(project)
    expect(siteReport(project, detected).slice(0, 4)).toEqual([
      'Permissions',
      '  net.tcp.listen.local 8080   accept connections on this device                       main.js:6',
      '  net.tcp.connect *:6667      connect to this server                                  orivon.json:4',
      '  fs.quotaBytes 1073741824    keep files in a private folder, up to this many bytes   orivon.json:6'
    ])
    const same = projectOf({ ...SITE, 'orivon.json': ADDED.replace('"*:6697"', '"irc.libera.chat:6667"') })
    expect(siteReport(same, await detect(same)).filter((line) => line.includes('irc.libera.chat'))).toEqual(['  net.tcp.connect irc.libera.chat:6667   connect to this server                                  orivon.json:4'])
  })

  it('prints a row of detection on a reserved port at the line of the code whatever a wildcard of the file says, since the manifest holds it', async () => {
    const wide = projectOf({ ...SITE, 'orivon.json': ADDED.replace('"*:6697"', '"*:*"') })
    const detected = await detect(wide)
    expect(siteReport(wide, detected).slice(0, 5)).toEqual([
      'Permissions',
      '  net.tcp.connect irc.libera.chat:6667   connect to this server                                  main.js:5',
      '  net.tcp.listen.local 8080              accept connections on this device                       main.js:6',
      '  net.tcp.connect *:*                    connect to this server                                  orivon.json:4',
      '  fs.quotaBytes 1073741824               keep files in a private folder, up to this many bytes   orivon.json:6'
    ])
    expect(composeManifest(wide, detected).manifest.capabilities).toMatchObject({ net: { tcp: { connect: ['*:*', 'irc.libera.chat:6667'] } } })
    const range = projectOf({ ...SITE, 'orivon.json': ADDED.replace('"*:6697"', '"irc.libera.chat:6660-6699"') })
    expect(siteReport(range, await detect(range)).filter((line) => line.includes('irc.libera.chat'))).toEqual([
      '  net.tcp.connect irc.libera.chat:6667        connect to this server                                  main.js:5',
      '  net.tcp.connect irc.libera.chat:6660-6699   connect to this server                                  orivon.json:4'
    ])
  })

  it('prints each row of the manifest once, and never a row of a use the manifest leaves out', () => {
    const found = detection({ net: { https: { connect: ['api.example.com:443', 'api.example.com:8443'] }, tcp: { listen: { local: ['8080', '49152-65535'] } } }, protocols: ['ipfs', 'magnet'] }, [
      row('net.https.connect', 'api.example.com:443', 5), row('net.https.connect', 'api.example.com:8443', 6),
      row('net.tcp.listen.local', '8080', 9), row('net.tcp.listen.local', '49152-65535', 10), row('protocols', 'ipfs', 12), row('protocols', 'magnet', 13)
    ])
    const file = '{\n  "capabilities": {\n    "net": {\n      "https": { "connect": ["*:443"] },\n      "tcp": { "listen": { "local": ["8000-8100"] } }\n    },\n    "protocols": ["magnet"]\n  }\n}\n'
    expect(placed(projectOf({ 'orivon.json': file }), found)).toEqual([
      'net.https.connect *:443 orivon.json:4',
      'net.tcp.listen.local 8000-8100 orivon.json:5',
      'protocols magnet orivon.json:7',
      'net.https.connect api.example.com:8443 src/App.tsx:6',
      'protocols ipfs src/App.tsx:12'
    ])
  })

  it('prints the ports a file writes for a listen or a bind of port 0, and no free range beside them, and the detected free range where the file writes no port there', () => {
    const FREE = '49152-65535'
    const found = detection({ net: { tcp: { listen: { local: [FREE], network: [FREE] } }, udp: { bind: { local: [FREE] } } } }, [
      row('net.tcp.listen.local', FREE, 4), row('net.tcp.listen.network', FREE, 5), row('net.udp.bind.local', FREE, 6)
    ])
    const file = '{\n  "capabilities": {\n    "net": {\n      "tcp": { "listen": { "local": ["9100-9110"], "network": [] } },\n      "udp": { "bind": { "local": ["9200"] } }\n    }\n  }\n}\n'
    expect(placed(projectOf({ 'orivon.json': file }), found)).toEqual([
      'net.tcp.listen.local 9100-9110 orivon.json:4',
      'net.udp.bind.local 9200 orivon.json:5',
      `net.tcp.listen.network ${FREE} src/App.tsx:5`
    ])
    expect(placed(projectOf({ 'orivon.json': '{ "detectPermissions": false, "capabilities": { "net": { "tcp": { "listen": { "local": ["9100"] } } } } }\n' }), found)).toEqual(['net.tcp.listen.local 9100 orivon.json:1'])
  })

  it('keeps detection\'s rows beside the file\'s in an object both write, each at its own line', () => {
    const file = '{\n  "capabilities": {\n    "net": { "tcp": { "listen": { "network": ["8080"] } } },\n    "media": { "microphone": true }\n  }\n}\n'
    const found = detection({ net: { tcp: { listen: { local: ['8080'] } } }, media: { camera: true } }, [row('net.tcp.listen.local', '8080', 14), row('media.camera', null, 20)])
    expect(placed(projectOf({ 'orivon.json': file }), found)).toEqual([
      'net.tcp.listen.network 8080 orivon.json:3',
      'media.microphone orivon.json:4',
      'net.tcp.listen.local 8080 src/App.tsx:14',
      'media.camera src/App.tsx:20'
    ])
    expect(manifestRows(projectOf({ 'orivon.json': file }), found).find((one) => one.permission === 'net.tcp.listen.network')?.reads).toBe(words.READS_TCP_LISTEN_NETWORK)
  })

  it('puts each item of a list at its own line, keeps detection\'s entry the list does not name at the code\'s line, and a list under a permission\'s own key under the permission, as detection prints it', () => {
    const file = '{\n  "capabilities": {\n    "net": { "https": { "connect": [\n      "api.example.com:443",\n      "cdn.example.com:443"\n    ] } },\n    "web": { "embed": { "origins": ["https://example.com"] } }\n  }\n}\n'
    const found = detection({ web: { embed: { origins: ['https://other.example'] } } }, [row('web.embed', 'https://other.example', 9)])
    expect(placed(projectOf({ 'orivon.json': file }), found)).toEqual([
      'net.https.connect api.example.com:443 orivon.json:4',
      'net.https.connect cdn.example.com:443 orivon.json:5',
      'web.embed https://example.com orivon.json:7',
      'web.embed https://other.example src/App.tsx:9'
    ])
  })

  it('prints the file\'s alone with detectPermissions off, and no block where it writes none', () => {
    const found = detection({ fs: {}, net: { tcp: { listen: { local: ['8080'] } } } }, [row('fs', null, 3), row('net.tcp.listen.local', '8080', 14)])
    expect(placed(projectOf({ 'orivon.json': '{\n  "detectPermissions": false,\n  "capabilities": { "secrets": {} }\n}\n' }), found)).toEqual(['secrets orivon.json:3'])
    expect(permissionsBlock(manifestRows(projectOf({ 'orivon.json': '{ "detectPermissions": false }\n' }), found))).toEqual([])
  })

  it('prints an empty object the file writes only where the manifest holds nothing more under it', () => {
    const found = detection({ media: { camera: true }, fs: {} }, [row('media.camera', null, 20), row('fs', null, 3)])
    const project = projectOf({ 'orivon.json': '{\n  "capabilities": {\n    "media": {},\n    "fs": {}\n  }\n}\n' })
    expect(placed(project, found)).toEqual(['fs orivon.json:4', 'media.camera src/App.tsx:20'])
  })

  it('leaves out every row of detection below a value the file writes that is not an object, which replaces them all', () => {
    const found = detection({ net: { tcp: { connect: ['irc.libera.chat:6667'] } } }, [row('net.tcp.connect', 'irc.libera.chat:6667', 5)])
    expect(placed(projectOf({ 'orivon.json': '{ "capabilities": { "net": { "tcp": [] } } }\n' }), found)).toEqual([])
  })
})
