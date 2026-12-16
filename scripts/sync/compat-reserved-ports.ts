// The ports a network pattern of `capabilities.net` reaches only when it writes the port as one number, whatever its host: the browser keeps
// a `*` host (and a range, and a `*` port) from reaching mail, DNS, IRC and the remote-access ports unless the manifest's author typed the
// port. `start` and `build` must read a pattern as the browser does, so the list is read here and never typed in the SDK.
// The list is read from the syntax tree of the file the sync recorded, and the two statements the SDK relies on are compared with what they
// were: a port is reserved when it is in the set, and a pattern names it only when its port is that one number (not `*`, not a range that holds
// it). A list that moves or a statement that changes stops the sync.
import ts from 'typescript'
import { functionStatements, sameStatements } from './compat-manifest-rules.ts'
import { constInitializer, fail, literalOf, parseSource, unwrap } from './ts-source.ts'

export const RESERVED_PORTS_SOURCE = 'src/broker/policy/reserved-ports.ts'

const MAX_PORT = 65535

const IS_RESERVED = ['return RESERVED_PORTS.has(port)'] as const
/** One pattern names a port exactly only when its port reads as the single number: `*` and a range, even one that holds it, do not. */
const NAMES_EXACTLY = [
  'if (pattern === null) return false',
  'const spec = parsePortSpec(pattern.port)',
  "return spec !== null && spec !== 'any' && spec.lo === port && spec.hi === port"
] as const

/** The array `new Set([...])` is given, or undefined for any other expression. */
function setOf (node: ts.Expression): ts.Expression | undefined {
  const value = unwrap(node)
  const [argument, ...rest] = ts.isNewExpression(value) ? value.arguments ?? [] : []
  return ts.isNewExpression(value) && ts.isIdentifier(value.expression) && value.expression.text === 'Set' && argument !== undefined && rest.length === 0 && ts.isArrayLiteralExpression(unwrap(argument)) ? argument : undefined
}

/** The ports `RESERVED_PORTS` of the recorded file holds, sorted, after checking that a port is asked of it and named as the SDK reads them. */
export function readReservedPorts (text: string): number[] {
  const source = parseSource(text, RESERVED_PORTS_SOURCE)
  const initializer = constInitializer(source, 'RESERVED_PORTS')
  if (initializer === undefined) return fail(RESERVED_PORTS_SOURCE, 'has no `const RESERVED_PORTS`, the ports a pattern reaches only by writing the port as one number')
  const list = setOf(initializer)
  if (list === undefined) return fail(RESERVED_PORTS_SOURCE, 'RESERVED_PORTS is no longer `new Set([...])` of port numbers')
  const items = literalOf(list, RESERVED_PORTS_SOURCE, 'RESERVED_PORTS')
  const ports = Array.isArray(items) ? items : []
  ports.forEach((port, index) => {
    if (typeof port !== 'number') fail(RESERVED_PORTS_SOURCE, `RESERVED_PORTS[${String(index)}] is not a port number`)
  })
  const numbers = ports as number[]
  const outside = numbers.find((port) => !Number.isInteger(port) || port < 1 || port > MAX_PORT)
  if (outside !== undefined) return fail(RESERVED_PORTS_SOURCE, `RESERVED_PORTS holds ${String(outside)}, which is no port`)
  const twice = numbers.find((port, index) => numbers.indexOf(port) !== index)
  if (twice !== undefined) return fail(RESERVED_PORTS_SOURCE, `RESERVED_PORTS holds ${String(twice)} twice`)
  sameStatements(RESERVED_PORTS_SOURCE, 'isReservedPort', source, functionStatements(source, RESERVED_PORTS_SOURCE, 'isReservedPort'), IS_RESERVED)
  sameStatements(RESERVED_PORTS_SOURCE, 'patternNamesPortExactly', source, functionStatements(source, RESERVED_PORTS_SOURCE, 'patternNamesPortExactly'), NAMES_EXACTLY)
  return [...numbers].sort((a, b) => a - b)
}
