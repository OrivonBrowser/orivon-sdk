// What the visitor page's own script says of the two values a project may hand it, which is the whole answer: this file runs the package's
// `core.js` as a page would load it, in a realm that holds a fake document and nothing else, and asks it. So a project file refuses the address
// and the mount that the page would not use, and no second grammar of them exists to drift from the page's. The page's own line, which `init`
// writes as the description of a project that has none, is read from there too.
import vm from 'node:vm'
import { visitorBytes } from './visitor.ts'

interface Place { hostname: string, pathname: string, search: string, hash: string }
interface Core {
  targetOf: (place: Place, config: { address?: string, mount?: string }) => string | undefined
  mountOf: (place: Place, config: { address?: string, mount?: string }) => string
  WORDS: { line: string }
}

/** A page on an ordinary domain: the address the page is on maps to nothing, so the declared address and mount are what it answers by. */
const ORDINARY: Place = { hostname: 'example.com', pathname: '/', search: '', hash: '' }
const HAND_OVER = 'orivon-gate:core'

let loaded: Core | undefined

/** The functions of `core.js`, handed over as the second script receives them. Throws when the package's file cannot be read or hands over nothing. */
function core (): Core {
  if (loaded !== undefined) return loaded
  const listeners: ((event: { detail: { core?: Core } }) => void)[] = []
  const document = {
    addEventListener: (type: string, listener: (event: { detail: { core?: Core } }) => void) => { if (type === HAND_OVER) listeners.push(listener) },
    removeEventListener: () => undefined
  }
  vm.runInContext(visitorBytes('core.js').toString('utf8'), vm.createContext({ document }))
  const detail: { core?: Core } = {}
  for (const listener of listeners.splice(0)) listener({ detail })
  if (detail.core === undefined) throw new Error(`core.js answered no ${HAND_OVER} event`)
  loaded = detail.core
  return loaded
}

/** Whether the visitor page would take `address` as the one it hands to Orivon from an ordinary domain. */
export const visitorAcceptsAddress = (address: string): boolean => core().targetOf(ORDINARY, { address }) !== undefined

/** The line the visitor page says what a Web3site needs in, as its script holds it. */
export const visitorDefaultLine = (): string => core().WORDS.line

/** Whether the visitor page would take `mount` as the path the site is served under, which it ignores when it is no path. */
export const visitorAcceptsMount = (mount: string): boolean => core().mountOf(ORDINARY, { mount }) !== ''
