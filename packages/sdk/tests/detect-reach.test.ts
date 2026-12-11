// The key a listen or a bind is declared under, for each shape of its arguments. As the Web3sites page says, detection
// always picks the narrower reach, `local`, which a listen on every interface falls back to under a grant of `local` alone;
// where the code writes every interface out, or a host it does not write, a warning names `network`, the key to widen to.
// Port 0, or none, is declared as the ports a system hands out for it; one other host, which Orivon cannot open, and a
// pipe are no row.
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
  it('on a host of this device, or on no host, is declared under local with no warning', () => {
    const { rows, warnings, found } = read([
      listen([8080, '127.0.0.1'], 1), listen([8081, 'localhost', null], 2), listen([{ port: 8082, host: '::1' }], 3), listen([8083, 'LocalHost'], 4),
      listen([8084], 5), listen([8085, null], 6), listen([{ port: 8086 }], 7), listen([8087, 511], 8)
    ], { 2: [null, null, fn], 6: [null, fn] })
    expect(rows).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((line) => `net.tcp.listen.local ${String(8079 + line)} ${String(line)}`))
    expect(warnings).toEqual([])
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080', '8081', '8082', '8083', '8084', '8085', '8086', '8087'] } } } })
  })

  it('on every interface written out is declared under local, with a warning that names network, the key to widen to', () => {
    const { rows, warnings, found } = read([listen([8080, '0.0.0.0'], 1), listen([{ port: 8081, host: '::' }], 2)])
    expect(rows).toEqual(['net.tcp.listen.local 8080 1', 'net.tcp.listen.local 8081 2'])
    expect(warnings).toEqual(['network-reach 1', 'network-reach 2'])
    expect(found.warnings[0]?.text).toBe(words.warnNetworkReach('0.0.0.0', 'net.tcp.listen', '8080'))
  })

  it('on port 0, or on none, is declared with the ports a system hands out for it, under local', () => {
    const { rows, warnings } = read([listen([], 1), listen([0], 2), listen([null], 3), listen([{ host: '127.0.0.1' }], 4), listen([{ port: 0, host: '0.0.0.0' }], 5)], { 3: [fn] })
    expect(FREE_PORTS).toBe('49152-65535')
    expect(rows).toEqual([`net.tcp.listen.local ${FREE_PORTS} 1`])
    expect(warnings).toEqual(['network-reach 5'])
  })

  it('on a host the code does not write is declared under local, the narrower reach, with a warning that names network', () => {
    const { rows, warnings, found } = read([listen([8080, null], 1), listen([{ port: 8081, host: null }], 2)])
    expect(rows).toEqual(['net.tcp.listen.local 8080 1', 'net.tcp.listen.local 8081 2'])
    expect(warnings).toEqual(['network-reach 1', 'network-reach 2'])
    expect(found.warnings[0]?.text).toBe(words.warnNetworkReach(null, 'net.tcp.listen', '8080'))
  })

  it('on one other address is no row, since Orivon opens a port on this device or on every interface only, and a warning that says so', () => {
    const { rows, warnings, found } = read([listen([8080, '192.168.1.20'], 1), listen([{ port: 8081, host: 'example.com' }], 2), listen([8082, '127.0.0.2'], 3)])
    expect(rows).toEqual([])
    expect(warnings).toEqual(['network-reach 1', 'network-reach 2', 'network-reach 3'])
    expect(found.warnings[0]?.text).toBe(words.warnOneHost('192.168.1.20', 'net.tcp.listen', '8080'))
  })

  it('on a port the code does not write is one warning that names local, whatever its host', () => {
    const { rows, found } = read([listen([null], 1), listen([null, '127.0.0.1'], 2), listen([{ port: null, host: '0.0.0.0' }], 3), listen([null, null], 4)])
    expect(rows).toEqual([])
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.text} ${String(warning.line)}`)).toEqual([1, 2, 3, 4].map((line) => `port ${words.warnPort('net.tcp.listen.local', '<port>')} ${String(line)}`))
  })

  it('on a pipe is no TCP port: no row and no warning', () => {
    expect(read([listen(['/tmp/app.sock'], 1), listen([{ path: '/tmp/app.sock' }], 2)])).toMatchObject({ rows: [], warnings: [] })
  })

  it('in a package, on a port it does not write, is the warning of an address the package builds, naming local', () => {
    const { found } = read([use('net', 'Server.listen', [null, null], 1, false), use('dgram', 'Socket.bind', [null, null], 2, false)], { 1: [null, fn] })
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.text} ${String(warning.line)}`)).toEqual([
      `built-address ${words.warnBuiltAddress('net.tcp.listen.local')} 1`,
      `built-address ${words.warnBuiltAddress('net.udp.bind.local')} 2`
    ])
  })
})

describe('a datagram socket', () => {
  it('binds under local as a server listens, and warns where it binds every interface written out or an address the code does not write', () => {
    const { rows, warnings, found } = read([
      bind([6771], 1), bind([6772, '127.0.0.1'], 2), bind([{ port: 5353, address: '0.0.0.0' }], 3), bind([6773, ''], 4), bind([{ port: 6774, address: 'localhost', exclusive: true }], 5), bind([6775, null], 6), bind([6776, null], 7)
    ], { 6: [null, fn] })
    expect(rows).toEqual(['net.udp.bind.local 6771 1', 'net.udp.bind.local 6772 2', 'net.udp.bind.local 5353 3', 'net.udp.bind.local 6773 4', 'net.udp.bind.local 6774 5', 'net.udp.bind.local 6775 6', 'net.udp.bind.local 6776 7'])
    expect(warnings).toEqual(['network-reach 3', 'network-reach 7'])
    expect(found.warnings[0]?.text).toBe(words.warnNetworkReach('0.0.0.0', 'net.udp.bind', '5353'))
    expect(found.capabilities).toEqual({ net: { udp: { bind: { local: ['5353', '6771', '6772', '6773', '6774', '6775', '6776'] } } } })
  })

  it('bound with no port, or a callback alone, binds one Orivon picks', () => {
    const { rows } = read([bind([], 1), bind([null], 2), bind([{ address: '127.0.0.1' }], 3)], { 2: [fn] })
    expect(rows).toEqual([`net.udp.bind.local ${FREE_PORTS} 1`])
  })
})
