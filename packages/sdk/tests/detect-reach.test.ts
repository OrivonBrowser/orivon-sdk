// The key a listen or a bind is declared under, for each shape of its arguments: the one Orivon asks the person for when the
// code opens the port, and the one its refusal names. A host of this device asks for `local`, no host or every interface
// for `network`, and port 0 for a port Orivon picks inside the ranges declared.
import { describe, expect, it } from 'vitest'
import type { UseNotes } from '../src/detect/args.ts'
import { permissionsOf } from '../src/detect/permissions.ts'
import type { Use } from '../src/detect/types.ts'
import { FREE_PORTS } from '../src/detect/rules-net.ts'
import * as words from '../src/words.ts'

const use = (module: string, member: string, args: Use['args'], line: number, own = true): Use =>
  ({ module, member, args, file: own ? 'main.js' : 'node_modules/peers/index.js', line, column: 1, own, package: own ? null : 'peers', role: 'main' })
const listen = (args: Use['args'], line: number): Use => use('net', 'Server.listen', args, line)
const bind = (args: Use['args'], line: number): Use => use('dgram', 'Socket.bind', args, line)
/** A callback in the place of an argument, as the scanner notes one. */
const fn = { fn: true } as const

/** Each row as `<permission> <value> <line>`, and each warning as `<kind> <line>`. */
function read (uses: readonly Use[], notes: Readonly<Record<number, UseNotes>> = {}): { rows: string[], warnings: string[], found: ReturnType<typeof permissionsOf> } {
  const found = permissionsOf(uses, { notes: new Map(uses.map((one) => [one, notes[one.line] ?? []])) })
  return {
    rows: found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${String(row.line)}`),
    warnings: found.warnings.map((warning) => `${warning.kind} ${String(warning.line)}`),
    found
  }
}

describe('a server', () => {
  it('on a host of this device is declared under local: the refusal asks for local or network', () => {
    const { rows, warnings } = read([listen([8080, '127.0.0.1'], 1), listen([8081, 'localhost', null], 2), listen([{ port: 8082, host: '::1' }], 3), listen([8083, 'LocalHost'], 4)], { 2: [null, null, fn] })
    expect(rows).toEqual(['net.tcp.listen.local 8080 1', 'net.tcp.listen.local 8081 2', 'net.tcp.listen.local 8082 3', 'net.tcp.listen.local 8083 4'])
    expect(warnings).toEqual([])
  })

  it('with no host, or every interface, is declared under network, the key the refusal names first', () => {
    const { rows, warnings, found } = read([
      listen([8080], 1), listen([8081, null], 2), listen([8082, '0.0.0.0'], 3), listen([{ port: 8083 }], 4), listen([{ port: 8084, host: '::' }], 5), listen([8085, 511], 6)
    ], { 2: [null, fn] })
    expect(rows).toEqual(['net.tcp.listen.network 8080 1', 'net.tcp.listen.network 8081 2', 'net.tcp.listen.network 8082 3', 'net.tcp.listen.network 8083 4', 'net.tcp.listen.network 8084 5', 'net.tcp.listen.network 8085 6'])
    expect(warnings).toEqual([])
    expect(found.rows[0]?.reads).toBe(words.READS_TCP_LISTEN_NETWORK)
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { network: ['8080', '8081', '8082', '8083', '8084', '8085'] } } } })
  })

  it('on port 0, or on none, is declared with the ports a system hands out for it, under the key of its host', () => {
    const { rows, warnings, found } = read([listen([], 1), listen([0], 2), listen([null], 3), listen([{ host: '127.0.0.1' }], 4), listen([{ port: 0, host: '0.0.0.0' }], 5)], { 3: [fn] })
    expect(FREE_PORTS).toBe('49152-65535')
    expect(rows).toEqual([`net.tcp.listen.network ${FREE_PORTS} 1`, `net.tcp.listen.local ${FREE_PORTS} 4`])
    expect(warnings).toEqual([])
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { network: [FREE_PORTS], local: [FREE_PORTS] } } } })
  })

  it('on a host the code does not write is declared under local, the narrower reach, with a warning that names network', () => {
    const { rows, warnings, found } = read([listen([8080, null], 1), listen([{ port: 8081, host: null }], 2)])
    expect(rows).toEqual(['net.tcp.listen.local 8080 1', 'net.tcp.listen.local 8081 2'])
    expect(warnings).toEqual(['network-reach 1', 'network-reach 2'])
    expect(found.warnings[0]?.text).toBe(words.warnNetworkReach('net.tcp.listen', '8080'))
  })

  it('on one other address is no row, since Orivon opens a port on this device or on every interface only, and a warning that says so', () => {
    const { rows, warnings, found } = read([listen([8080, '192.168.1.20'], 1), listen([{ port: 8081, host: 'example.com' }], 2)])
    expect(rows).toEqual([])
    expect(warnings).toEqual(['network-reach 1', 'network-reach 2'])
    expect(found.warnings[0]?.text).toBe(words.warnOneHost('192.168.1.20', 'net.tcp.listen', '8080'))
  })

  it('on a port the code does not write is a warning that names the key of its host', () => {
    const { rows, found } = read([listen([null], 1), listen([null, '127.0.0.1'], 2), listen([{ port: null }], 3)])
    expect(rows).toEqual([])
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.text}`)).toEqual([
      `port ${words.warnPort('net.tcp.listen.network', '<port>')}`,
      `port ${words.warnPort('net.tcp.listen.local', '<port>')}`,
      `port ${words.warnPort('net.tcp.listen.network', '<port>')}`
    ])
  })

  it('on a pipe is no TCP port: no row and no warning', () => {
    expect(read([listen(['/tmp/app.sock'], 1), listen([{ path: '/tmp/app.sock' }], 2)])).toMatchObject({ rows: [], warnings: [] })
  })

  it('in a package, on a port it does not write, is the warning of an address the package builds, naming the key of its host', () => {
    const { found } = read([use('net', 'Server.listen', [null, null], 1, false)], { 1: [null, fn] })
    expect(found.warnings).toEqual([{ kind: 'built-address', text: words.warnBuiltAddress('net.tcp.listen.network'), file: 'node_modules/peers/index.js', line: 1 }])
  })

  it('on a host and a port the code does not write is one warning, naming network, which covers whichever host it opens on', () => {
    const { found } = read([listen([null, null], 1), use('dgram', 'Socket.bind', [null, null], 2, false)])
    expect(found.warnings.map((warning) => warning.text)).toEqual([words.warnPort('net.tcp.listen.network', '<port>'), words.warnBuiltAddress('net.udp.bind.network')])
  })
})

describe('a datagram socket', () => {
  it('binds under the key of its address as a server listens under its host\'s', () => {
    const { rows, found } = read([
      bind([6771], 1), bind([6772, '127.0.0.1'], 2), bind([{ port: 5353, address: '0.0.0.0' }], 3), bind([6773, ''], 4), bind([{ port: 6774, address: 'localhost', exclusive: true }], 5), bind([6775, null], 6)
    ], { 6: [null, fn] })
    expect(rows).toEqual(['net.udp.bind.network 6771 1', 'net.udp.bind.local 6772 2', 'net.udp.bind.network 5353 3', 'net.udp.bind.network 6773 4', 'net.udp.bind.local 6774 5', 'net.udp.bind.network 6775 6'])
    expect(found.rows[0]?.reads).toBe(words.READS_UDP_BIND_NETWORK)
    expect(found.capabilities).toEqual({ net: { udp: { bind: { network: ['5353', '6771', '6773', '6775'], local: ['6772', '6774'] } } } })
  })

  it('bound with no port, or a callback alone, binds one Orivon picks', () => {
    const { rows } = read([bind([], 1), bind([null], 2), bind([{ address: '127.0.0.1' }], 3)], { 2: [fn] })
    expect(rows).toEqual([`net.udp.bind.network ${FREE_PORTS} 1`, `net.udp.bind.local ${FREE_PORTS} 3`])
  })
})
