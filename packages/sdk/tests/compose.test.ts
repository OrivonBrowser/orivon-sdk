// `composeManifest`: the manifest a project serves, from the manifest keys of `orivon.json`, `package.json` and what detection
// found, held to the rules of the manifest's root. The fences of the Web3sites page are its fixtures.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadCompat } from '../src/compat.ts'
import { detect } from '../src/detect/index.ts'
import type { Detection, PermissionRow } from '../src/detect/types.ts'
import { problem, warning } from '../src/findings.ts'
import { NO_DETECTION, composeManifest, detectionOf, manifestText } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'

/** The `orivon.json` fences of the Web3sites page (docs/build/web3sites.mdx), as the page writes them. */
const PAGE_FENCES = [
  `{
  "capabilities": {
    "net": {
      "tcp": { "connect": ["*:6697"] }
    },
    "fs": { "quotaBytes": 1073741824 }
  }
}`,
  `{
  "framework": "react",
  "detectPermissions": false
}`
]

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** The project of a folder named `name` that holds `orivon.json` and, when given, `package.json`. */
function projectOf (orivon: unknown, pkg?: unknown, name = 'notes-app'): Project {
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-compose-'))
  folders.push(parent)
  const folder = join(parent, name)
  mkdirSync(folder)
  writeFileSync(join(folder, 'orivon.json'), typeof orivon === 'string' ? orivon : JSON.stringify(orivon))
  if (pkg !== undefined) writeFileSync(join(folder, 'package.json'), JSON.stringify(pkg))
  const loaded = loadProject(folder)
  expect(loaded.findings).toEqual([])
  return loaded.project as Project
}

const row = (permission: string, value: string | null, line = 3): PermissionRow => ({ permission, value, reads: 'what the person reads', file: 'src/App.tsx', line })
const detection = (capabilities: Detection['capabilities'], rows: PermissionRow[] = []): Detection => ({ uses: [], rows, capabilities, warnings: [] })

describe('the fields composeManifest fills', () => {
  it('writes orivonApiVersion 0 and the entry index.html, and takes id, name and version from package.json', () => {
    const { manifest, problems } = composeManifest(projectOf({}, { name: 'notes', version: '1.2.3' }), NO_DETECTION)
    expect(manifest).toEqual({ orivonApiVersion: 0, id: 'notes', name: 'notes', version: '1.2.3', entry: 'index.html', capabilities: {} })
    expect(problems).toEqual([])
  })

  it('names a site by the productName of package.json before its name, as Electron does, and takes the id from the name alone', () => {
    const { manifest } = composeManifest(projectOf({}, { name: 'freetube', productName: 'FreeTube', version: '0.24.0' }), NO_DETECTION)
    expect(manifest).toMatchObject({ id: 'freetube', name: 'FreeTube', version: '0.24.0' })
    expect(composeManifest(projectOf({ name: 'Notes' }, { name: 'freetube', productName: 'FreeTube' }), NO_DETECTION).manifest.name).toBe('Notes')
  })

  it('takes the name of package.json where its productName is empty or is not text', () => {
    expect(composeManifest(projectOf({}, { name: 'notes', productName: '  ' }), NO_DETECTION).manifest.name).toBe('notes')
    expect(composeManifest(projectOf({}, { name: 'notes', productName: 7 }), NO_DETECTION).manifest.name).toBe('notes')
  })

  it('takes what orivon.json writes over package.json', () => {
    const { manifest } = composeManifest(projectOf({ id: 'com.acme.notes', name: 'Notes', version: '2.0.0', entry: 'app.html' }, { name: 'notes', version: '1.2.3' }), NO_DETECTION)
    expect(manifest).toMatchObject({ id: 'com.acme.notes', name: 'Notes', version: '2.0.0', entry: 'app.html' })
  })

  it('takes the folder\'s name and 0.1.0 with no package.json, and never an id from the domain', () => {
    const { manifest } = composeManifest(projectOf({ domain: 'notes.example.eth' }), NO_DETECTION)
    expect(manifest).toMatchObject({ id: 'notes-app', name: 'notes-app', version: '0.1.0', domain: 'notes.example.eth' })
  })

  it('takes the first page of an electron block as the entry, as the site holds it (its folder is the site), unless orivon.json writes one', () => {
    const electron = { main: 'src/main.js', page: ['dist/index.html', 'dist/worker.html'] }
    expect(composeManifest(projectOf({ electron }), NO_DETECTION).manifest.entry).toBe('index.html')
    expect(composeManifest(projectOf({ electron: { main: 'm.js', page: 'static/main.html' } }), NO_DETECTION).manifest.entry).toBe('main.html')
    expect(composeManifest(projectOf({ electron, entry: 'index.html' }), NO_DETECTION).manifest.entry).toBe('index.html')
  })

  it('writes none of the SDK keys', () => {
    const { manifest } = composeManifest(projectOf({ framework: 'react', port: 4790, gate: 'off', name: 'Notes' }), NO_DETECTION)
    expect(Object.keys(manifest)).toEqual(['orivonApiVersion', 'id', 'name', 'version', 'entry', 'capabilities'])
  })
})

describe('the capabilities', () => {
  it('are the detected ones merged with the file\'s: objects member by member, a list as the file\'s entries and then the detected ones, and a value of the file at any other leaf', () => {
    const detected = detection({ fs: {}, net: { tcp: { listen: { local: ['8080'] }, connect: ['irc.example.com:6667'] } } })
    const project = projectOf({ capabilities: { net: { tcp: { connect: ['*:6697'] } }, fs: { quotaBytes: 1073741824 } } })
    expect(composeManifest(project, detected).manifest.capabilities).toEqual({ fs: { quotaBytes: 1073741824 }, net: { tcp: { listen: { local: ['8080'] }, connect: ['*:6697', 'irc.example.com:6667'] } } })
  })

  it('hold the file\'s entries first, in the order it writes them, and then each detected entry the file\'s list does not hold', () => {
    const detected = detection({ net: { https: { connect: ['api.example.com:443', 'cdn.example.com:443'] } } })
    const project = projectOf({ capabilities: { net: { https: { connect: ['www.example.com:443', 'cdn.example.com:443', 'a.example.org:443'] } } } })
    expect(composeManifest(project, detected).manifest.capabilities).toEqual({ net: { https: { connect: ['www.example.com:443', 'cdn.example.com:443', 'a.example.org:443', 'api.example.com:443'] } } })
  })

  it('add the detected entries to an empty list, and to a list the file writes under a key detection does not touch', () => {
    const detected = detection({ net: { https: { connect: ['api.example.com:443'] } } })
    expect(composeManifest(projectOf({ capabilities: { net: { https: { connect: [] } } } }), detected).manifest.capabilities).toEqual({ net: { https: { connect: ['api.example.com:443'] } } })
    expect(composeManifest(projectOf({ capabilities: { net: { tcp: { connect: ['irc.example.com:6667'] } } } }), detected).manifest.capabilities).toEqual({ net: { https: { connect: ['api.example.com:443'] }, tcp: { connect: ['irc.example.com:6667'] } } })
  })

  it('leave out a detected host the file\'s patterns already cover, as the one reader of a host reads them, and keep one they do not', () => {
    const detected = detection({ net: { https: { connect: ['api.example.com:443', 'api.example.com:8443', 'example.com:443', 'rr3.cdn.example.net:443', 'www.example.org:443'] } } })
    const listed = (...patterns: string[]): unknown => (composeManifest(projectOf({ capabilities: { net: { https: { connect: patterns } } } }), detected).manifest.capabilities as { net: { https: { connect: string[] } } }).net.https.connect
    expect(listed('*:443')).toEqual(['*:443', 'api.example.com:8443'])
    expect(listed('*:*')).toEqual(['*:*'])
    expect(listed('*.example.com:443', '*.example.net:*')).toEqual(['*.example.com:443', '*.example.net:*', 'api.example.com:8443', 'example.com:443', 'www.example.org:443'])
    expect(listed('api.example.com:443-8443')).toEqual(['api.example.com:443-8443', 'example.com:443', 'rr3.cdn.example.net:443', 'www.example.org:443'])
  })

  it('reach a name or a public address with a wildcard, and this computer or a private address only by naming it', () => {
    const detected = detection({ net: { tcp: { connect: ['localhost:3000', '127.0.0.1:3000', '192.168.1.5:3000', '93.184.216.34:3000', 'dev.localhost:3000', 'app.example.com:3000'] } } })
    const listed = (...patterns: string[]): unknown => (composeManifest(projectOf({ capabilities: { net: { tcp: { connect: patterns } } } }), detected).manifest.capabilities as { net: { tcp: { connect: string[] } } }).net.tcp.connect
    expect(listed('*:*')).toEqual(['*:*', 'localhost:3000', '127.0.0.1:3000', '192.168.1.5:3000', 'dev.localhost:3000'])
    expect(listed('localhost:3000-3010', '192.168.1.5:3000')).toEqual(['localhost:3000-3010', '192.168.1.5:3000', '127.0.0.1:3000', '93.184.216.34:3000', 'dev.localhost:3000', 'app.example.com:3000'])
  })

  it('add a detected port a written port or range does not hold whole, and no other', () => {
    const detected = detection({ net: { tcp: { listen: { local: ['8080', '9000'], network: ['6881'] } }, udp: { bind: { network: ['6771', '65000'] } } } })
    const written = { capabilities: { net: { tcp: { listen: { local: ['8000-8100', '3000'] } }, udp: { bind: { network: ['1024-6771'] } } } } }
    expect(composeManifest(projectOf(written), detected).manifest.capabilities).toEqual({
      net: { tcp: { listen: { local: ['8000-8100', '3000', '9000'], network: ['6881'] } }, udp: { bind: { network: ['1024-6771', '65000'] } } }
    })
  })

  it('add a detected scheme or origin the file does not hold, as written', () => {
    const detected = detection({ protocols: ['ipfs', 'magnet'], web: { embed: { origins: ['https://example.com', 'https://example.org'] } } })
    const written = { capabilities: { protocols: ['magnet', 'web+x'], web: { embed: { origins: ['https://example.org'] } } } }
    expect(composeManifest(projectOf(written), detected).manifest.capabilities).toEqual({ protocols: ['magnet', 'web+x', 'ipfs'], web: { embed: { origins: ['https://example.org', 'https://example.com'] } } })
  })

  it('keep the file\'s value at a leaf that is no list, where detection has one too: a number and a true', () => {
    const detected = detection({ fs: { quotaBytes: 1 }, media: { camera: true } })
    const written = { capabilities: { fs: { quotaBytes: 1073741824 }, media: { camera: true, microphone: true } } }
    expect(composeManifest(projectOf(written), detected).manifest.capabilities).toEqual({ fs: { quotaBytes: 1073741824 }, media: { camera: true, microphone: true } })
  })

  it('are the file\'s alone with detectPermissions false', () => {
    const detected = detection({ fs: {}, secrets: {} })
    expect(composeManifest(projectOf({ detectPermissions: false, capabilities: { fs: {} } }), detected).manifest.capabilities).toEqual({ fs: {} })
    expect(composeManifest(projectOf({ detectPermissions: false }), detected).manifest.capabilities).toEqual({})
  })

  it('warn of each detected use a manifest without detection\'s entries leaves out, at its file and line, and of none a list of the file leaves out, since detection adds them', () => {
    const rows = [row('net.tcp.connect', 'irc.example.com:6667', 7), row('net.tcp.listen.local', '8080', 14), row('fs', null, 3)]
    const detected = detection({ fs: {}, net: { tcp: { connect: ['irc.example.com:6667'], listen: { local: ['8080'] } } } }, rows)
    const written = projectOf({ capabilities: { net: { tcp: { connect: ['*:6697'], listen: { local: ['8000-8100'] } } } } })
    expect(composeManifest(written, detected).problems).toEqual([])
    const off = projectOf({ detectPermissions: false })
    expect(composeManifest(off, detected).problems.map((found) => found.file)).toEqual(['src/App.tsx:7', 'src/App.tsx:14', 'src/App.tsx:3'])
    const offWritten = projectOf({ detectPermissions: false, capabilities: { net: { tcp: { connect: ['*:6697'], listen: { local: ['8000-8100'] } } } } })
    expect(composeManifest(offWritten, detected).problems).toEqual([
      warning('src/App.tsx:7', words.composeNotDeclared('net.tcp.connect', 'irc.example.com:6667')),
      warning('src/App.tsx:3', words.composeNotDeclared('fs', null))
    ])
    expect(composeManifest(projectOf({}), detected).problems).toEqual([])
  })

  it('hold a range detection declares, for a port Orivon picks, only where the file writes no port or range there, and no other port with it where it writes one', () => {
    const detected = detection({ net: { udp: { bind: { network: ['49152-65535'] } } } }, [row('net.udp.bind.network', '49152-65535', 9)])
    const held = (written: string[]): unknown => {
      const { manifest, problems } = composeManifest(projectOf({ capabilities: { net: { udp: { bind: { network: written } } } } }), detected)
      expect(problems).toEqual([])
      return (manifest.capabilities as { net: { udp: { bind: { network: string[] } } } }).net.udp.bind.network
    }
    expect(held(['6771', '1024-65535'])).toEqual(['6771', '1024-65535'])
    expect(held(['49152-65535'])).toEqual(['49152-65535'])
    expect(held(['50000-65535'])).toEqual(['50000-65535'])
    expect(held(['9100'])).toEqual(['9100'])
    expect(held([])).toEqual(['49152-65535'])
    const off = (written: string[]): string[] => composeManifest(projectOf({ detectPermissions: false, capabilities: { net: { udp: { bind: { network: written } } } } }), detected).problems.map((found) => found.file)
    expect(off(['6771', '1024-65535'])).toEqual([])
    expect(off(['50000-65535'])).toEqual([])
    // The list left empty is one Orivon refuses, beside the range it leaves out.
    expect(off([])).toEqual(['orivon.json:1', 'src/App.tsx:9'])
  })

  it('give a listen or a bind of port 0 the ports the file writes for it, under local and under network, for a server and a socket, and the free range only where the file writes none', () => {
    const FREE = '49152-65535'
    const free = (permission: string, line: number): PermissionRow => row(permission, FREE, line)
    const detected = detection(
      { net: { tcp: { listen: { local: [FREE], network: [FREE] } }, udp: { bind: { local: [FREE], network: [FREE] } } } },
      [free('net.tcp.listen.local', 4), free('net.tcp.listen.network', 5), free('net.udp.bind.local', 6), free('net.udp.bind.network', 7)]
    )
    const listing = { local: ['9100-9110'], network: ['9200'] }
    const written = { capabilities: { net: { tcp: { listen: listing }, udp: { bind: listing } } } }
    const { manifest, problems } = composeManifest(projectOf(written), detected)
    expect(manifest.capabilities).toEqual(written.capabilities)
    expect(problems).toEqual([])
    expect(composeManifest(projectOf({ ...written, detectPermissions: false }), detected).problems).toEqual([])
    const empty = { local: [], network: ['9200'] }
    expect(composeManifest(projectOf({ capabilities: { net: { tcp: { listen: empty }, udp: { bind: empty } } } }), detected).manifest.capabilities).toEqual({
      net: { tcp: { listen: { local: [FREE], network: ['9200'] } }, udp: { bind: { local: [FREE], network: ['9200'] } } }
    })
    expect(composeManifest(projectOf({ detectPermissions: false, capabilities: { net: { tcp: { listen: empty }, udp: { bind: empty } } } }), detected).problems.map((found) => found.file)).toEqual(['orivon.json:1', 'orivon.json:1', 'src/App.tsx:4', 'src/App.tsx:6'])
    expect(composeManifest(projectOf({ capabilities: { net: { tcp: { listen: { local: ['not a port'] } } } } }), detected).manifest.capabilities).toMatchObject({ net: { tcp: { listen: { local: ['not a port', FREE] } } } })
  })

  it('must hold fs for an Electron app that lists files, which its start writes into the private folder before its main runs: left out, that is a problem and no warning', () => {
    const electron = { main: 'main.js', page: 'index.html', files: ['static'] }
    const detected = detection({ fs: {} }, [{ permission: 'fs', value: null, reads: words.READS_FS, file: 'orivon.json', line: 1 }])
    expect(composeManifest(projectOf({ electron }), detected).manifest.capabilities).toEqual({ fs: {} })
    expect(composeManifest(projectOf({ electron }), detected).problems).toEqual([])
    expect(composeManifest(projectOf({ electron, detectPermissions: false }), detected).problems).toEqual([problem('orivon.json:1', words.composeElectronNeedsFiles)])
    expect(composeManifest(projectOf({ electron, detectPermissions: false, capabilities: { fs: { quotaBytes: 1024 } } }), detected).problems).toEqual([])
    expect(composeManifest(projectOf({ detectPermissions: false }), detected).problems, 'a site with no electron block is warned as for any permission').toEqual([warning('orivon.json:1', words.composeNotDeclared('fs', null))])
  })

  it('warns, as for any permission, of an fs an Electron app\'s code asks for that the capabilities leave out, when the app lists no files: its start does not wait for it', () => {
    const detected = detection({ fs: {} }, [{ permission: 'fs', value: null, reads: words.READS_FS, file: 'main.js', line: 2 }])
    for (const electron of [{ main: 'main.js', page: 'index.html' }, { main: 'main.js', page: 'index.html', files: [] }]) {
      expect(composeManifest(projectOf({ electron, detectPermissions: false }), detected).problems).toEqual([warning('main.js:2', words.composeNotDeclared('fs', null))])
    }
  })

  it('cover a server a wildcard pattern names: the manifest does not repeat it, and with detection off it is no warning', () => {
    const detected = detection({ net: { https: { connect: ['api.example.com:443'] } } }, [row('net.https.connect', 'api.example.com:443')])
    const written = { capabilities: { net: { https: { connect: ['*:443'] } } } }
    expect(composeManifest(projectOf(written), detected)).toMatchObject({ problems: [], manifest: { capabilities: written.capabilities } })
    expect(composeManifest(projectOf({ ...written, detectPermissions: false }), detected).problems).toEqual([])
  })

  it('cover a server a sub-domain wildcard names, which is every name under the domain and never the domain', () => {
    const rows = [row('net.https.connect', 'rr3.example.com:443', 4), row('net.https.connect', 'example.com:443', 5)]
    const detected = detection({ net: { https: { connect: ['rr3.example.com:443', 'example.com:443'] } } }, rows)
    const held = (pattern: string, off = false): { connect: unknown, problems: unknown } => {
      const { manifest, problems } = composeManifest(projectOf({ detectPermissions: !off, capabilities: { net: { https: { connect: [pattern] } } } }), detected)
      return { connect: (manifest.capabilities as { net: { https: { connect: string[] } } }).net.https.connect, problems: problems.map((found) => found.file) }
    }
    expect(held('*.example.com:443')).toEqual({ connect: ['*.example.com:443', 'example.com:443'], problems: [] })
    expect(held('*.example.com:8443')).toEqual({ connect: ['*.example.com:8443', 'rr3.example.com:443', 'example.com:443'], problems: [] })
    expect(held('*.example.com:443', true)).toEqual({ connect: ['*.example.com:443'], problems: ['src/App.tsx:5'] })
    expect(held('*.example.com:8443', true).problems).toEqual(['src/App.tsx:4', 'src/App.tsx:5'])
  })
})

describe('a reserved port', () => {
  const rows = [row('net.tcp.connect', 'irc.libera.chat:6667', 7), row('net.tcp.connect', 'api.example.com:443', 8)]
  const detected = detection({ net: { tcp: { connect: ['irc.libera.chat:6667', 'api.example.com:443'] } } }, rows)
  const held = (patterns: string[], off = false): { connect: unknown, problems: string[] } => {
    const { manifest, problems } = composeManifest(projectOf({ detectPermissions: !off, capabilities: { net: { tcp: { connect: patterns } } } }), detected)
    return { connect: (manifest.capabilities as { net: { tcp: { connect: string[] } } }).net.tcp.connect, problems: problems.map((found) => found.file) }
  }

  it('is never covered by a * host, a * port or a range: a detected entry on one stays in the manifest, and a port that is not reserved is covered as before', () => {
    expect(held(['*:*']).connect).toEqual(['*:*', 'irc.libera.chat:6667'])
    expect(held(['*.libera.chat:*']).connect).toEqual(['*.libera.chat:*', 'irc.libera.chat:6667', 'api.example.com:443'])
    expect(held(['*:6660-6699']).connect).toEqual(['*:6660-6699', 'irc.libera.chat:6667', 'api.example.com:443'])
    expect(held(['*.libera.chat:6660-6699']).connect).toEqual(['*.libera.chat:6660-6699', 'irc.libera.chat:6667', 'api.example.com:443'])
    expect(held(['irc.libera.chat:*']).connect).toEqual(['irc.libera.chat:*', 'irc.libera.chat:6667', 'api.example.com:443'])
    expect(held(['irc.libera.chat:6000-7000']).connect).toEqual(['irc.libera.chat:6000-7000', 'irc.libera.chat:6667', 'api.example.com:443'])
    expect(held(['*:*', '*.example.com:*']).connect).toEqual(['*:*', '*.example.com:*', 'irc.libera.chat:6667'])
  })

  it('is covered by a pattern that writes the port as one number, whatever its host', () => {
    for (const pattern of ['*:6667', '*:6667-6667', '*.libera.chat:6667', 'irc.libera.chat:6667', 'IRC.libera.chat.:6667']) expect(held([pattern]).connect, pattern).toEqual([pattern, 'api.example.com:443'])
    expect(held(['*:6697']).connect, 'another reserved port is no naming of this one').toEqual(['*:6697', 'irc.libera.chat:6667', 'api.example.com:443'])
  })

  it('is covered from the pattern that names it alone, never from a naming in one pattern and a host in another', () => {
    expect(held(['irc.example.net:6667', '*:*']).connect).toEqual(['irc.example.net:6667', '*:*', 'irc.libera.chat:6667'])
    expect(held(['*:6667', 'irc.libera.chat:*']).connect).toEqual(['*:6667', 'irc.libera.chat:*', 'api.example.com:443'])
  })

  it('is a warning at the line of the code, which names the host and the port to write, where the manifest is the file\'s alone and a wildcard is all it has', () => {
    expect(held(['*:*'], true).problems).toEqual(['src/App.tsx:7'])
    expect(held(['*:*'], true).problems).toEqual(composeManifest(projectOf({ detectPermissions: false, capabilities: { net: { tcp: { connect: ['*:*'] } } } }), detected).problems.map((found) => found.file))
    expect(composeManifest(projectOf({ detectPermissions: false, capabilities: { net: { tcp: { connect: ['*:*'] } } } }), detected).problems).toEqual([warning('src/App.tsx:7', words.composeNotDeclared('net.tcp.connect', 'irc.libera.chat:6667'))])
    expect(held(['*:6667'], true).problems, 'the port written as one number covers the use, and the other is left out').toEqual(['src/App.tsx:8'])
    expect(held(['*:6667', '*:443'], true).problems).toEqual([])
    expect(held(['irc.libera.chat:6667', 'api.example.com:443'], true).problems).toEqual([])
  })

  it('holds for a server a datagram goes to and a server a request goes to as for a connection', () => {
    const found = detection({ net: { udp: { send: ['dns.example.com:53'] }, https: { connect: ['mail.example.com:587'] } } })
    const manifest = composeManifest(projectOf({ capabilities: { net: { udp: { send: ['*:*'] }, https: { connect: ['*:*'] } } } }), found).manifest
    expect(manifest.capabilities).toEqual({ net: { udp: { send: ['*:*', 'dns.example.com:53'] }, https: { connect: ['*:*', 'mail.example.com:587'] } } })
  })

  it('is no reserved port of an Orivon synced before the list was recorded', () => {
    const older = loadCompat().find((entry) => entry.reservedPorts === undefined)
    expect(older, 'the table holds an entry synced before the field').toBeDefined()
    const project = projectOf({ orivon: older?.commit.slice(0, 9), capabilities: { net: { tcp: { connect: ['*:*'] } } } })
    expect(composeManifest(project, detected).manifest.capabilities).toEqual({ net: { tcp: { connect: ['*:*'] } } })
  })
})

describe('a listen or a bind that takes "*"', () => {
  const written = '{\n  "capabilities": {\n    "net": {\n      "tcp": { "listen": { "local": ["8080", "*"] } },\n      "udp": { "bind": { "network": ["*"] } }\n    }\n  }\n}\n'

  it('is a problem about orivon.json at the line that writes it, so that start and build stop with it', () => {
    expect(composeManifest(projectOf(written), NO_DETECTION).problems).toEqual([
      problem('orivon.json:4', words.bindPortWildcard('capabilities.net.tcp.listen.local[1]', 'listen')),
      problem('orivon.json:5', words.bindPortWildcard('capabilities.net.udp.bind.network[0]', 'bind'))
    ])
  })

  it('is no problem as a port or a range, and no other finding of the root changes its file', () => {
    expect(composeManifest(projectOf({ capabilities: { net: { tcp: { listen: { local: ['8080', '6660-6699'] } }, udp: { bind: { network: ['6881-6889'] } } } } }), NO_DETECTION).problems).toEqual([])
    expect(composeManifest(projectOf({ version: 'one' }), NO_DETECTION).problems).toEqual([problem('orivon.json', words.versionNotSemver('one'))])
  })

  it('is refused with detectPermissions off as well: the file\'s capabilities are the manifest\'s alone', () => {
    const off = projectOf({ detectPermissions: false, capabilities: { net: { tcp: { listen: { local: ['*'] } } } } })
    expect(composeManifest(off, NO_DETECTION).problems).toEqual([problem('orivon.json:1', words.bindPortWildcard('capabilities.net.tcp.listen.local[0]', 'listen'))])
  })
})

describe('a host of a connect or a send that writes "*"', () => {
  const written = '{\n  "capabilities": {\n    "net": {\n      "https": { "connect": ["*.example.com:443", "*.co.uk:443"] },\n      "tcp": { "connect": ["a.*.example.com:443"] },\n      "udp": { "send": ["*.localhost:5000"] }\n    }\n  }\n}\n'

  it('is a problem about orivon.json at the line that writes it, so that start and build stop with it, and a sub-domain wildcard beside it is none', () => {
    expect(composeManifest(projectOf(written), NO_DETECTION).problems).toEqual([
      problem('orivon.json:4', words.hostPublicSuffix('capabilities.net.https.connect[1]', '*.co.uk:443', 'co.uk', '*.example.co.uk:443')),
      problem('orivon.json:5', words.hostStarMisplaced('capabilities.net.tcp.connect[0]', 'a.*.example.com:443', '*.example.com:443')),
      problem('orivon.json:6', words.hostOneLabelAfterStar('capabilities.net.udp.send[0]', '*.localhost:5000', 'localhost'))
    ])
  })

  it('is no problem as a sub-domain wildcard of a domain, with any port, in each of the three lists', () => {
    const ok = { capabilities: { net: { https: { connect: ['*.example.com:443', '*.googlevideo.com:*'] }, tcp: { connect: ['*.example.org:6660-6699'] }, udp: { send: ['*.example.net:5000', '*:*'] } } } }
    expect(composeManifest(projectOf(ok), NO_DETECTION).problems).toEqual([])
  })

  it('is refused with detectPermissions off as well: the file\'s capabilities are the manifest\'s alone', () => {
    const off = projectOf({ detectPermissions: false, capabilities: { net: { https: { connect: ['*.github.io:443'] } } } })
    expect(composeManifest(off, NO_DETECTION).problems).toEqual([problem('orivon.json:1', words.hostPublicSuffix('capabilities.net.https.connect[0]', '*.github.io:443', 'github.io', '*.example.github.io:443'))])
  })
})

describe('what is wrong with the result', () => {
  it('is a problem about orivon.json, as the manifest\'s reader says it', () => {
    expect(composeManifest(projectOf({ version: 'one' }), NO_DETECTION).problems).toEqual([problem('orivon.json', words.versionNotSemver('one'))])
    expect(composeManifest(projectOf({ name: '  ' }), NO_DETECTION).problems).toEqual([problem('orivon.json', words.nameEmpty('  '))])
    expect(composeManifest(projectOf({ capabilities: { colour: {} } }), NO_DETECTION).problems.map((found) => found.level)).toEqual(['problem'])
  })
})

describe('the orivon.json fences of the Web3sites page', () => {
  it.each(PAGE_FENCES)('load and compose a valid manifest: %s', (fence) => {
    const project = projectOf(fence, { name: 'my-web3site', version: '0.1.0' })
    const { manifest, problems } = composeManifest(project, NO_DETECTION)
    expect(problems).toEqual([])
    expect(manifest).toMatchObject({ orivonApiVersion: 0, id: 'my-web3site', name: 'my-web3site', version: '0.1.0', entry: 'index.html' })
    expect(JSON.parse(manifestText(manifest))).toEqual(manifest)
  })

  it('keep what the first one declares, which detection then merges with', () => {
    const { manifest } = composeManifest(projectOf(PAGE_FENCES[0] as string), NO_DETECTION)
    expect(manifest.capabilities).toEqual({ net: { tcp: { connect: ['*:6697'] } }, fs: { quotaBytes: 1073741824 } })
  })
})

describe('detectionOf', () => {
  it('is the one detection start and build compose from: what the source of the project needs, and nothing for a project with no source to read', async () => {
    expect(await detectionOf(projectOf({}))).toEqual(NO_DETECTION)
    const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-compose-'))
    try {
      writeFileSync(join(folder, 'orivon.json'), '{ "framework": "html" }')
      writeFileSync(join(folder, 'index.html'), '<!doctype html>\n<script type="module" src="./main.js"></script>\n')
      writeFileSync(join(folder, 'main.js'), "import { writeFile } from 'node:fs/promises'\nawait writeFile('a.txt', 'a')\n")
      const detected = await detectionOf(loadProject(folder).project as Project)
      expect(detected.rows.map((row) => row.permission)).toEqual(['fs'])
      expect(detected.capabilities).toEqual((await detect(loadProject(folder).project as Project)).capabilities)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})

describe('the storage of a program a plugin runs', () => {
  const plugin = [{ plugin: 'p', manifest: { capabilities: { fs: {} } } }]
  const made = (written: Record<string, unknown>) => composeManifest(projectOf(written), NO_DETECTION, plugin)
  const asksForSize = (written: Record<string, unknown>): boolean => made(written).problems.some((one) => one.what === words.QUOTA_UNSET)

  it('gets no size by itself, which would cut a site that is out off from what its people keep: the build says that none is named', () => {
    expect(made({}).manifest.capabilities).toEqual({ fs: {} })
    expect(asksForSize({})).toBe(true)
  })

  it('is the size the file names', () => {
    expect(made({ capabilities: { fs: { quotaBytes: 5 } } }).manifest.capabilities).toEqual({ fs: { quotaBytes: 5 } })
    expect(asksForSize({ capabilities: { fs: { quotaBytes: 5 } } })).toBe(false)
  })
})
