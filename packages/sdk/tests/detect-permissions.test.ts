// The rules that turn uses into permissions, and the Permissions block they are printed as.
import { describe, expect, it } from 'vitest'
import type { UseNotes } from '../src/detect/args.ts'
import { PERMISSION_RULES, READS, permissionsOf } from '../src/detect/permissions.ts'
import { columns, permissionsBlock } from '../src/detect/table.ts'
import type { Use } from '../src/detect/types.ts'
import * as words from '../src/words.ts'

const use = (over: Partial<Use>): Use => ({ module: 'fs', member: null, args: [], file: 'src/App.tsx', line: 1, column: 1, own: true, package: null, role: 'page', ...over })
const listen = (args: Use['args'], line = 14, file = 'src/App.tsx', module = 'http'): Use => use({ module, member: 'Server.listen', args, line, file })

/** The block the page prints for its React example, byte for byte. */
const PAGE_BLOCK = [
  'Permissions',
  '  fs                          keep files in a private folder      src/App.tsx:3',
  '  net.tcp.listen.local 8080   accept connections on this device   src/App.tsx:14'
].join('\n')

describe('the permission rules', () => {
  it('are one for each permission of the page\'s table, in its order', () => {
    expect(PERMISSION_RULES.map((rule) => rule.permission)).toEqual([
      'net.https.connect', 'net.tcp.connect', 'net.tcp.listen', 'net.udp.bind', 'net.udp.send',
      'fs', 'secrets', 'fetch', 'web.embed', 'media', 'integrations', 'devices', 'protocols'
    ])
  })

  it('take an import of fs or fs/promises in the project\'s own files as fs, once, at the first by file and then line', () => {
    const found = permissionsOf([
      use({ module: 'fs/promises', file: 'src/notes.ts', line: 2 }),
      use({ module: 'fs', file: 'src/App.tsx', line: 3 }),
      use({ module: 'fs/promises', member: 'readFile', args: ['note.txt'], file: 'src/App.tsx', line: 11 }),
      use({ module: 'fs', file: 'node_modules/lib/index.js', own: false, package: 'lib' })
    ])
    expect(found.rows).toEqual([{ permission: 'fs', value: null, reads: words.READS_FS, file: 'src/App.tsx', line: 3 }])
    expect(found.capabilities).toEqual({ fs: {} })
    expect(found.warnings).toEqual([])
  })

  it('take a listen on a net, http or https server with a port written in the code as a listen on that port, once for each key and port', () => {
    const found = permissionsOf([
      listen([8080, '127.0.0.1', null]),
      listen([{ port: 9090, host: '127.0.0.1' }], 4, 'src/server.ts', 'net'),
      listen(['8081'], 9, 'src/server.ts', 'https'),
      listen([8080], 20, 'src/Other.tsx'),
      listen([8080, 'localhost'], 21, 'src/Other.tsx'),
      use({ module: 'dgram', member: 'Socket.bind', args: [6881] })
    ])
    expect(found.rows.filter((row) => row.permission.startsWith('net.tcp.listen.'))).toEqual([
      { permission: 'net.tcp.listen.local', value: '8080', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/App.tsx', line: 14 },
      { permission: 'net.tcp.listen.network', value: '8080', reads: words.READS_TCP_LISTEN_NETWORK, file: 'src/Other.tsx', line: 20 },
      { permission: 'net.tcp.listen.local', value: '9090', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/server.ts', line: 4 },
      { permission: 'net.tcp.listen.network', value: '8081', reads: words.READS_TCP_LISTEN_NETWORK, file: 'src/server.ts', line: 9 }
    ])
    expect(found.capabilities.net?.tcp).toEqual({ listen: { local: ['8080', '9090'], network: ['8080', '8081'] } })
  })

  it('warn with the file and line of a listen whose port the code does not write, or writes outside the ports there are, and declare nothing for it', () => {
    const found = permissionsOf([listen([null], 7, 'main.js', 'net'), listen([70000], 10, 'main.js'), listen([{ port: null, host: 'localhost' }], 12, 'main.js')])
    expect(found.rows).toEqual([])
    expect(found.capabilities).toEqual({})
    expect(found.warnings).toEqual([
      { kind: 'port', text: words.warnPort('net.tcp.listen.network', '<port>'), file: 'main.js', line: 7 },
      { kind: 'port', text: words.warnPort('net.tcp.listen.network', '<port>'), file: 'main.js', line: 10 },
      { kind: 'port', text: words.warnPort('net.tcp.listen.local', '<port>'), file: 'main.js', line: 12 }
    ])
  })

  it('merge the capabilities of every rule into one manifest shape', () => {
    expect(permissionsOf([use({ line: 3 }), listen([8080])]).capabilities).toEqual({ fs: {}, net: { tcp: { listen: { network: ['8080'] } } } })
  })
})

/** The rows and warnings of `uses`, each a short line, with the notes given by the index of a use. */
function read (uses: readonly Use[], notes: Readonly<Record<number, UseNotes>> = {}, declared?: unknown): { rows: string[], warnings: string[], capabilities: unknown } {
  const map = new Map(Object.entries(notes).map(([index, note]) => [uses[Number(index)] as Use, note]))
  const found = permissionsOf(uses, { notes: map, declared })
  return {
    rows: found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`),
    warnings: found.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)}`),
    capabilities: found.capabilities
  }
}

const call = (module: string, member: string, args: Use['args'], line = 1, over: Partial<Use> = {}): Use => use({ module, member, args, line, file: 'main.js', ...over })

describe('a connection', () => {
  it('over https, tls or the page\'s fetch is net.https.connect to the host and port the code writes, 443 by default', () => {
    const found = read([
      call('https', 'get', ['https://api.example.com/v1'], 1),
      call('https', 'request', [{ hostname: 'Files.Example.com', path: '/a' }], 2),
      call('https', 'request', ['https://api.example.com/', { port: 8443 }], 3),
      call('tls', 'connect', [{ host: 'mail.example.com', port: 993 }], 4),
      call('tls', 'connect', [6697, 'irc.libera.chat', { rejectUnauthorized: true }], 5),
      call('web', 'fetch', ['https://example.com/feed.xml'], 6),
      call('web', 'fetch', [new URL('https://[::1]:9443/x').href], 7),
      call('https', 'get', ['http://plain.example.com/'], 8),
      call('web', 'fetch', ['/api/notes'], 9),
      call('web', 'fetch', [], 10)
    ])
    expect(found.rows).toEqual([
      'net.https.connect api.example.com:443 main.js:1', 'net.https.connect files.example.com:443 main.js:2', 'net.https.connect api.example.com:8443 main.js:3',
      'net.https.connect mail.example.com:993 main.js:4', 'net.https.connect irc.libera.chat:6697 main.js:5', 'net.https.connect example.com:443 main.js:6',
      'net.https.connect [::1]:9443 main.js:7'
    ])
    expect(found.warnings).toEqual([])
    expect(found.capabilities).toEqual({ net: { https: { connect: ['[::1]:9443', 'api.example.com:443', 'api.example.com:8443', 'example.com:443', 'files.example.com:443', 'irc.libera.chat:6697', 'mail.example.com:993'] } } })
  })

  it('reads the server of an address built from parts when the text it starts with holds the whole origin, and warns when it does not', () => {
    const found = read([
      call('web', 'fetch', [null], 1),
      call('web', 'fetch', [null], 2),
      call('web', 'fetch', [null], 3),
      call('web', 'fetch', [null], 4),
      call('https', 'get', [null], 5)
    ], { 0: [{ head: 'https://api.example.com/items/', built: true }], 1: [{ head: 'https://', built: true }], 2: [{ head: '/api/', built: true }], 3: [null] })
    expect(found.rows).toEqual(['net.https.connect api.example.com:443 main.js:1'])
    expect(found.warnings).toEqual(['built-address main.js:2', 'host main.js:5'])
  })

  it('with net is net.tcp.connect, to localhost when the code names no host, and nothing for a socket of a path', () => {
    const found = read([
      call('net', 'connect', [6667, 'irc.libera.chat'], 1),
      call('net', 'createConnection', [{ host: '10.0.0.2', port: 25 }], 2),
      call('net', 'Socket.connect', [6668, null], 3),
      call('net', 'connect', [6669], 4),
      call('net', 'connect', ['/tmp/app.sock'], 5),
      call('net', 'connect', [{ path: '/tmp/app.sock' }], 6)
    ], { 2: [null, { fn: true }] })
    expect(found.rows).toEqual(['net.tcp.connect irc.libera.chat:6667 main.js:1', 'net.tcp.connect 10.0.0.2:25 main.js:2', 'net.tcp.connect localhost:6668 main.js:3', 'net.tcp.connect localhost:6669 main.js:4'])
    expect(found.capabilities).toEqual({ net: { tcp: { connect: ['10.0.0.2:25', 'irc.libera.chat:6667', 'localhost:6668', 'localhost:6669'] } } })
  })

  it('warns of a host and of a port the code does not write, and of an address built from parts or in a package, with the line of each', () => {
    const found = read([
      call('net', 'connect', [6667, null], 1),
      call('net', 'connect', [null, 'irc.libera.chat'], 2),
      call('net', 'connect', [6667, null], 3),
      call('net', 'connect', [null], 4),
      call('net', 'connect', [null, null], 5, { file: 'node_modules/irc/index.js', own: false, package: 'irc' })
    ], { 2: [null, { built: true }] })
    expect(found.rows).toEqual([])
    expect(found.warnings).toEqual(['host main.js:1', 'port main.js:2', 'built-address main.js:3', 'host main.js:4', 'built-address node_modules/irc/index.js:5'])
    const texts = permissionsOf([call('net', 'connect', [6667, null], 1), call('net', 'connect', [null, 'irc.libera.chat'], 2)]).warnings.map((warning) => warning.text)
    expect(texts).toEqual([words.warnHost('net.tcp.connect', '*:6667'), words.warnPort('net.tcp.connect', 'irc.libera.chat:<port>')])
  })

  it('leaves out a warning about a capability orivon.json declares, whatever it declares there', () => {
    const uses = [call('net', 'connect', [6667, null], 1), call('web', 'fetch', [null], 2), call('dgram', 'Socket.bind', [null], 3)]
    expect(read(uses, { 1: [{ head: 'https://', built: true }] }).warnings).toEqual(['host main.js:1', 'built-address main.js:2', 'port main.js:3'])
    expect(read(uses, { 1: [{ head: 'https://', built: true }] }, { net: { tcp: { connect: ['*:6697'] }, https: { connect: [] } } }).warnings).toEqual(['port main.js:3'])
  })
})

describe('a server and a socket', () => {
  it('are declared under the key Orivon asks for at their host, and warn of a host that is neither this device nor every interface', () => {
    const found = read([
      listen([8080, '0.0.0.0'], 1, 'main.js'),
      listen([{ port: 8081, host: '192.168.1.20' }], 2, 'main.js', 'net'),
      listen([8082, 'localhost'], 3, 'main.js'),
      listen([8083, '::1'], 4, 'main.js', 'tls'),
      call('dgram', 'Socket.bind', [6881, '0.0.0.0'], 5),
      call('dgram', 'Socket.bind', [{ port: 6882, address: '127.0.0.1' }], 6)
    ])
    expect(found.rows.map((row) => row.split(' ').slice(0, 2).join(' '))).toEqual([
      'net.tcp.listen.network 8080', 'net.tcp.listen.local 8082', 'net.tcp.listen.local 8083', 'net.udp.bind.network 6881', 'net.udp.bind.local 6882'
    ])
    expect(found.warnings).toEqual(['network-reach main.js:2'])
    expect(permissionsOf([listen([{ port: 8081, host: '192.168.1.20' }], 2, 'main.js')]).warnings[0]?.text).toBe(words.warnOneHost('192.168.1.20', 'net.tcp.listen', '8081'))
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { network: ['8080'], local: ['8082', '8083'] } }, udp: { bind: { network: ['6881'], local: ['6882'] } } } })
  })

  it('send datagrams to the host and port of each form of send and of connect, and to localhost when no host is written', () => {
    const found = read([
      call('dgram', 'Socket.send', ['ping', 6881, 'router.example.com'], 1),
      call('dgram', 'Socket.send', [null, 0, null, 6882, '10.0.0.3'], 2),
      call('dgram', 'Socket.send', [null, 0, null, 6883], 3),
      call('dgram', 'Socket.send', ['ping', 6884, 'tracker.example.com', null], 4),
      call('dgram', 'Socket.connect', [6885, 'peer.example.com'], 5),
      call('dgram', 'Socket.send', ['ping'], 6),
      call('dgram', 'Socket.send', ['ping', null], 7),
      call('dgram', 'Socket.send', ['ping', null, null], 8)
    ], { 3: [null, null, null, { fn: true }], 6: [null, { fn: true }] })
    expect(found.rows).toEqual([
      'net.udp.send router.example.com:6881 main.js:1', 'net.udp.send 10.0.0.3:6882 main.js:2', 'net.udp.send localhost:6883 main.js:3',
      'net.udp.send tracker.example.com:6884 main.js:4', 'net.udp.send peer.example.com:6885 main.js:5'
    ])
    expect(found.warnings).toEqual(['host main.js:8'])
  })
})

describe('the permissions that are not about the network', () => {
  it('take fs once for each file that loads it, except a file whose every use of it is on a path the person picked', () => {
    const picked: UseNotes = [{ picked: true }, null]
    const uses = [
      use({ module: 'fs/promises', file: 'src/Open.tsx', line: 3 }),
      use({ module: 'fs/promises', member: 'readFile', args: [null, 'utf8'], file: 'src/Open.tsx', line: 10 }),
      use({ module: 'fs', file: 'src/Notes.tsx', line: 2 }),
      use({ module: 'fs', member: 'writeFileSync', args: ['note.txt', null], file: 'src/Notes.tsx', line: 8 }),
      use({ module: 'fs', member: 'readFileSync', args: [null], file: 'src/Notes.tsx', line: 9 })
    ]
    expect(read(uses, { 1: picked, 4: picked }).rows).toEqual(['fs src/Notes.tsx:2'])
    expect(read(uses.slice(0, 2), { 1: picked })).toEqual({ rows: [], warnings: [], capabilities: {} })
    expect(read(uses.slice(0, 2)).rows).toEqual(['fs src/Open.tsx:3'])
  })

  it('warn of a write or a truncate of a size the code sets, a mebibyte or more, unless orivon.json declares quotaBytes', () => {
    const uses = [
      call('fs', 'writeFileSync', ['big.bin', null], 1),
      call('fs/promises', 'truncate', ['big.bin', 1073741824], 2),
      call('fs', 'writeFileSync', ['small.bin', null], 3),
      call('fs', 'ftruncateSync', [null, 4096], 4)
    ]
    const notes = { 0: [null, { size: 536870912 }], 2: [null, { size: 16 }] }
    expect(read(uses, notes).warnings).toEqual(['quota main.js:1', 'quota main.js:2'])
    expect(permissionsOf(uses.slice(0, 1), { notes: new Map([[uses[0] as Use, notes[0]]]) }).warnings[0]?.text).toBe(words.WARN_QUOTA)
    expect(read(uses, notes, { fs: { quotaBytes: 1073741824 } }).warnings).toEqual([])
  })

  it('take secrets, fetch, media, integrations and protocols from the calls that need them', () => {
    const found = read([
      call('electron', 'safeStorage.encryptString', ['x'], 1),
      call('orivon', 'fetch', ['docs.orivonstack.eth'], 2),
      call('web', 'fetch', ['ipfs://bafy/metadata.json'], 3),
      call('web', 'navigator.mediaDevices.getUserMedia', [{ audio: true, video: false }], 4),
      call('electron', 'desktopCapturer.getSources', [{ types: ['screen'] }], 5),
      call('orivon', 'getStandards', [], 6),
      call('electron', 'app.setAsDefaultProtocolClient', ['Magnet'], 7),
      call('electron', 'app.setAsDefaultProtocolClient', [null], 8),
      call('web', 'navigator.hid.requestDevice', [{ filters: [{ vendorId: 4660 }] }], 9)
    ])
    expect(found.rows).toEqual(['secrets main.js:1', 'fetch main.js:2', 'media.microphone main.js:4', 'media.screen main.js:5', 'integrations.list main.js:6', 'protocols magnet main.js:7'])
    expect(found.capabilities).toEqual({ secrets: {}, fetch: {}, media: { microphone: true, screen: true }, integrations: { list: true }, protocols: ['magnet'] })
  })

  it('take the camera and the microphone both when the constraints are not written, and neither from a getUserMedia that is only read', () => {
    expect(read([call('web', 'navigator.mediaDevices.getUserMedia', [null], 1)]).rows).toEqual(['media.camera main.js:1', 'media.microphone main.js:1'])
    expect(read([call('web', 'navigator.mediaDevices.getUserMedia', [{ video: { width: 1280 } }], 1)]).rows).toEqual(['media.camera main.js:1'])
    expect(read([call('web', 'navigator.mediaDevices.getUserMedia', [], 1)]).rows).toEqual([])
  })

  it('take the origin a <webview> shows, and warn of one whose address the code does not write', () => {
    const found = read([
      call('web', 'webview', ['https://example.com/watch?v=1'], 1),
      call('web', 'webview', [null], 2),
      call('web', 'webview', [null], 3),
      call('web', 'webview', ['about:blank'], 4),
      call('web', 'webview', [null], 5)
    ], { 1: [{ head: 'http://localhost:8080/', built: true }], 2: [{ head: 'https://', built: true }] })
    expect(found.rows).toEqual(['web.embed https://example.com main.js:1', 'web.embed http://localhost:8080 main.js:2'])
    expect(found.warnings).toEqual(['webview main.js:3', 'webview main.js:5'])
    expect(found.capabilities).toEqual({ web: { embed: { origins: ['http://localhost:8080', 'https://example.com'] } } })
  })

  it('read every permission a row prints in the words of the block: detection\'s, and the ones of the page\'s table only orivon.json writes', () => {
    const printed = ['net.https.connect', 'net.tcp.connect', 'net.tcp.listen.local', 'net.tcp.listen.network', 'net.udp.bind.local', 'net.udp.bind.network', 'net.udp.send', 'fs', 'secrets', 'fetch', 'web.embed', 'media.camera', 'media.microphone', 'media.screen', 'integrations.list', 'protocols']
    const written = ['fs.quotaBytes', 'devices.hid', 'net.udp.discovery', 'resources.openFiles', 'resources.programs', 'resources.threads', 'resources.sharedMemoryBytes']
    expect(Object.keys(READS).sort()).toEqual([...printed, ...written].sort())
    expect(Object.values(READS).every((text) => /^[a-z]/.test(text))).toBe(true)
  })
})

describe('the Permissions block', () => {
  it('prints the page\'s block from the page\'s two rows', () => {
    const rows = [
      { permission: 'net.tcp.listen.local', value: '8080', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/App.tsx', line: 14 },
      { permission: 'fs', value: null, reads: words.READS_FS, file: 'src/App.tsx', line: 3 }
    ]
    expect(permissionsBlock(rows).join('\n')).toBe(PAGE_BLOCK)
  })

  it('sorts by file and then by line, and prints nothing when there is no row', () => {
    const row = (file: string, line: number) => ({ permission: 'fs', value: null, reads: words.READS_FS, file, line })
    expect(permissionsBlock([row('src/b.ts', 2), row('src/a.ts', 10), row('src/a.ts', 9)]).map((line) => line.trim().split(/\s{3,}/).at(-1))).toEqual([words.PERMISSIONS_TITLE, 'src/a.ts:9', 'src/a.ts:10', 'src/b.ts:2'])
    expect(permissionsBlock([])).toEqual([])
  })

  it('is printed by the one rule of every block: two spaces, each cell padded to its column\'s longest plus three, the last cell not padded', () => {
    expect(columns([['a', 'bb', 'c'], ['dddd', 'e', 'ffffff']])).toEqual(['  a      bb   c', '  dddd   e    ffffff'])
    expect(columns([['✕ unsupported', 'electron.globalShortcut'], ['◐ partial', 'fs.readFileSync']])).toEqual([
      '  ✕ unsupported   electron.globalShortcut',
      '  ◐ partial       fs.readFileSync'
    ])
  })
})

describe('the words of a warning', () => {
  it('name a key as the Permissions block and Orivon\'s refusal write it, and say it goes under capabilities in orivon.json', () => {
    const texts = [
      words.warnHost('net.tcp.connect', '*:6667'),
      words.warnPort('net.tcp.listen.network', '<port>'),
      words.warnBuiltAddress('net.udp.bind.local'),
      words.warnNetworkReach('net.udp.bind', '6771'),
      words.warnOneHost('192.168.1.20', 'net.tcp.listen', '8080'),
      words.WARN_WEBVIEW,
      words.WARN_QUOTA
    ]
    for (const text of texts) {
      expect(text).not.toMatch(/capabilities\.\w/)
      expect(text).toMatch(/ under capabilities in orivon\.json\b/)
    }
    expect(words.warnPort('net.tcp.listen.network', '<port>')).toContain('add it to net.tcp.listen.network under capabilities in orivon.json')
    expect(words.warnNetworkReach('net.udp.bind', '6771')).toContain('add "6771" to net.udp.bind.network under capabilities in orivon.json')
  })
})
