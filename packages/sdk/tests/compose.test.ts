// `composeManifest`: the manifest a project serves, from the manifest keys of `orivon.json`, `package.json` and what detection
// found, held to the rules of the manifest's root. The fences of the Web3sites page are its fixtures.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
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
  it('are the detected ones merged with the file\'s: objects member by member, and the file\'s value at a leaf', () => {
    const detected = detection({ fs: {}, net: { tcp: { listen: { local: ['8080'] }, connect: ['irc.example.com:6667'] } } })
    const project = projectOf({ capabilities: { net: { tcp: { connect: ['*:6697'] } }, fs: { quotaBytes: 1073741824 } } })
    expect(composeManifest(project, detected).manifest.capabilities).toEqual({ fs: { quotaBytes: 1073741824 }, net: { tcp: { listen: { local: ['8080'] }, connect: ['*:6697'] } } })
  })

  it('are the file\'s alone with detectPermissions false', () => {
    const detected = detection({ fs: {}, secrets: {} })
    expect(composeManifest(projectOf({ detectPermissions: false, capabilities: { fs: {} } }), detected).manifest.capabilities).toEqual({ fs: {} })
    expect(composeManifest(projectOf({ detectPermissions: false }), detected).manifest.capabilities).toEqual({})
  })

  it('warn of each detected use the result does not cover, at its file and line', () => {
    const rows = [row('net.tcp.connect', 'irc.example.com:6667', 7), row('net.tcp.listen.local', '8080', 14), row('fs', null, 3)]
    const detected = detection({ fs: {}, net: { tcp: { connect: ['irc.example.com:6667'], listen: { local: ['8080'] } } } }, rows)
    const replaced = projectOf({ capabilities: { net: { tcp: { connect: ['*:6697'], listen: { local: ['8000-8100'] } } } } })
    expect(composeManifest(replaced, detected).problems).toEqual([warning('src/App.tsx:7', words.composeNotDeclared('net.tcp.connect', 'irc.example.com:6667'))])
    const off = projectOf({ detectPermissions: false })
    expect(composeManifest(off, detected).problems.map((found) => found.file)).toEqual(['src/App.tsx:7', 'src/App.tsx:14', 'src/App.tsx:3'])
    expect(composeManifest(projectOf({}), detected).problems).toEqual([])
  })

  it('cover a range detection declares, for a port Orivon picks, with a range written in orivon.json that holds it whole', () => {
    const detected = detection({ net: { udp: { bind: { network: ['49152-65535'] } } } }, [row('net.udp.bind.network', '49152-65535', 9)])
    const left = (written: string[]): string[] => composeManifest(projectOf({ capabilities: { net: { udp: { bind: { network: written } } } } }), detected).problems.map((found) => found.file)
    expect(left(['6771', '1024-65535'])).toEqual([])
    expect(left(['49152-65535'])).toEqual([])
    expect(left(['50000-65535'])).toEqual(['src/App.tsx:9'])
  })

  it('must hold fs for an Electron app, whose main process starts only once it may keep files: left out, that is a problem and no warning', () => {
    const electron = { main: 'main.js', page: 'index.html' }
    const detected = detection({ fs: {} }, [{ permission: 'fs', value: null, reads: words.READS_FS, file: 'orivon.json', line: 1 }])
    expect(composeManifest(projectOf({ electron }), detected).manifest.capabilities).toEqual({ fs: {} })
    expect(composeManifest(projectOf({ electron }), detected).problems).toEqual([])
    expect(composeManifest(projectOf({ electron, detectPermissions: false }), detected).problems).toEqual([problem('orivon.json:1', words.composeElectronNeedsFiles)])
    expect(composeManifest(projectOf({ electron, detectPermissions: false, capabilities: { fs: { quotaBytes: 1024 } } }), detected).problems).toEqual([])
    expect(composeManifest(projectOf({ detectPermissions: false }), detected).problems, 'a site with no electron block is warned as for any permission').toEqual([warning('orivon.json:1', words.composeNotDeclared('fs', null))])
  })

  it('cover a server a wildcard pattern names', () => {
    const detected = detection({ net: { https: { connect: ['api.example.com:443'] } } }, [row('net.https.connect', 'api.example.com:443')])
    expect(composeManifest(projectOf({ capabilities: { net: { https: { connect: ['*:443'] } } } }), detected).problems).toEqual([])
  })

  it('cover a server a sub-domain wildcard names, which is every name under the domain and never the domain', () => {
    const rows = [row('net.https.connect', 'rr3.example.com:443', 4), row('net.https.connect', 'example.com:443', 5)]
    const detected = detection({ net: { https: { connect: ['rr3.example.com:443', 'example.com:443'] } } }, rows)
    expect(composeManifest(projectOf({ capabilities: { net: { https: { connect: ['*.example.com:443'] } } } }), detected).problems).toEqual([
      warning('src/App.tsx:5', words.composeNotDeclared('net.https.connect', 'example.com:443'))
    ])
    expect(composeManifest(projectOf({ capabilities: { net: { https: { connect: ['*.example.com:8443'] } } } }), detected).problems.map((found) => found.file)).toEqual(['src/App.tsx:4', 'src/App.tsx:5'])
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
