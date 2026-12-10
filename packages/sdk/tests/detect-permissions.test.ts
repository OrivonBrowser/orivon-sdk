// The rules that turn uses into permissions, and the Permissions block they are printed as.
import { describe, expect, it } from 'vitest'
import { PERMISSION_RULES, permissionsOf } from '../src/detect/permissions.ts'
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
  it('are one row of data each, read in the words of the block', () => {
    expect(PERMISSION_RULES.map((rule) => [rule.permission, rule.reads])).toEqual([
      ['fs', words.READS_FS],
      ['net.tcp.listen.local', words.READS_TCP_LISTEN_LOCAL]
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

  it('take a listen on a net, http or https server with a port written in the code as a local listen on that port', () => {
    const found = permissionsOf([
      listen([8080, '127.0.0.1', null]),
      listen([{ port: 9090, host: '127.0.0.1' }], 4, 'src/server.ts', 'net'),
      listen(['8081'], 9, 'src/server.ts', 'https'),
      listen([8080], 20, 'src/Other.tsx'),
      use({ module: 'dgram', member: 'Socket.bind', args: [6881] })
    ])
    expect(found.rows).toEqual([
      { permission: 'net.tcp.listen.local', value: '8080', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/App.tsx', line: 14 },
      { permission: 'net.tcp.listen.local', value: '9090', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/server.ts', line: 4 },
      { permission: 'net.tcp.listen.local', value: '8081', reads: words.READS_TCP_LISTEN_LOCAL, file: 'src/server.ts', line: 9 }
    ])
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080', '8081', '9090'] } } } })
  })

  it('warn with the file and line of a listen whose port the code does not write, and declare nothing for it', () => {
    const found = permissionsOf([
      listen([null], 7, 'main.js', 'net'),
      listen([], 8, 'main.js'),
      listen([0], 9, 'main.js'),
      listen([70000], 10, 'main.js'),
      listen(['/tmp/socket'], 11, 'main.js'),
      listen([{ host: '127.0.0.1' }], 12, 'main.js')
    ])
    expect(found.rows).toEqual([])
    expect(found.capabilities).toEqual({})
    expect(found.warnings).toEqual([7, 8, 9, 10, 11, 12].map((line) => ({ kind: 'port', text: words.LISTEN_PORT_UNKNOWN, file: 'main.js', line })))
  })

  it('merge the capabilities of every rule into one manifest shape', () => {
    expect(permissionsOf([use({ line: 3 }), listen([8080])]).capabilities).toEqual({ fs: {}, net: { tcp: { listen: { local: ['8080'] } } } })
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
