import { describe, expect, it } from 'vitest'
import { readReservedPorts } from './compat-reserved-ports.ts'
import { RESERVED_PORTS_SOURCE } from './orivon-fixture-reserved.ts'
import { SyncError } from './sync-error.ts'

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

const LIST = '23, // telnet\n  25, 465, 587, // SMTP, SMTPS, submission\n  53, // DNS\n  139, 445, // NetBIOS session service, SMB\n  3389, // RDP\n  6667, 6697 // IRC, IRC over TLS'

describe('readReservedPorts', () => {
  it('lists the ports a connect pattern reaches only by writing the port as one number, sorted', () => {
    expect(readReservedPorts(RESERVED_PORTS_SOURCE)).toEqual([23, 25, 53, 139, 445, 465, 587, 3389, 6667, 6697])
  })

  it('follows a list that changes, since it is read and not typed', () => {
    expect(readReservedPorts(RESERVED_PORTS_SOURCE.replace(LIST, '25, 6667'))).toEqual([25, 6667])
    expect(readReservedPorts(RESERVED_PORTS_SOURCE.replace(LIST, `${LIST},\n  8080`))).toContain(8080)
  })

  it('stops when the set is gone, renamed, or no longer made of port numbers', () => {
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replaceAll('RESERVED_PORTS', 'CLOSED_PORTS')))).toContain('has no `const RESERVED_PORTS`')
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace(LIST, '25, SMTP')))).toContain('RESERVED_PORTS[1] is not made of literals')
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace(LIST, '25, 70000')))).toContain('RESERVED_PORTS holds 70000, which is no port')
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace(LIST, '25, 25')))).toContain('RESERVED_PORTS holds 25 twice')
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace(/new Set\(\[[^\]]*\]\)/, "new Set(['smtp'])")))).toContain('RESERVED_PORTS[0] is not a port number')
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace(/new Set\(\[[^\]]*\]\)/, '[25, 53]')))).toContain('RESERVED_PORTS is no longer `new Set([...])` of port numbers')
  })

  it('stops when the question a port is asked is no longer the set, so a port that is not in it stays outside', () => {
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace('RESERVED_PORTS.has(port)', 'port < 1024')))).toContain('isReservedPort is no longer `return RESERVED_PORTS.has(port)`')
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace('export function isReservedPort', 'export function isClosed')))).toContain('has no function `isReservedPort`')
  })

  it('stops when a range, or a port of `*`, can name a reserved port: only one number does', () => {
    const said = 'patternNamesPortExactly is no longer'
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace('spec.lo === port && spec.hi === port', 'spec.lo <= port && port <= spec.hi')))).toContain(said)
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace(" && spec !== 'any'", '')))).toContain(said)
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace('if (pattern === null) return false\n  ', '')))).toContain(said)
    expect(failureOf(() => readReservedPorts(RESERVED_PORTS_SOURCE.replace('export function patternNamesPortExactly', 'export function namesPort')))).toContain('has no function `patternNamesPortExactly`')
  })
})
