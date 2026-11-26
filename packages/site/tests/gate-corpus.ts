import { CID, KEY } from './gate-harness.ts'

// What the gate is asked to link, in every combination that has caused a browser to refuse one: names the browser's rules
// accept and refuse, paths with escaped separators and dot segments, queries and fragments with backslashes, escapes of a
// separator, a site's own `u=`, and values too long for a link.

const NAMES = [
  'vitalik.eth', 'a.b.eth', 'xn--n3h.eth', 'www.vitalik.eth', 'Vitalik.ETH', `ipfs://${CID}`, `ipns://${KEY}`, 'ipns://docs.ipfs.tech', 'ipfs://freetube.orivonstack.eth',
  // The browser refuses each of these names, so no rung can be linked.
  'a_b.eth', 'eth', '.eth', 'a..eth', '-a.eth', 'a b.eth', 'vitalik.eth.example', 'example.com', 'https://vitalik.eth', 'ipfs://', 'ipfs://a b', `ipfs://${'a'.repeat(254)}`, 'e\u0301.eth'
]
const PATHS = [
  '', '/', '/a/b', '/a%20b', '/a%2Fb', '/a%2fb', '/a%5Cb', '/a/../b', '/a/./b', '/%2e%2e/x', '/%2E/x', '/.%2e/x', '/a/b/', '/a..b/.c/d.', '/\u00e9', '/a b', '/a"b', '/a\\b',
  `/${'p'.repeat(2000)}`
]
const QUERIES = ['', '?', '?x=1', '?next=%2Fhome', '?next=%2fhome', '?u=1&flavour=ab', '?a=\\b', '?a=%5Cb', '?q=a%20b', '?x=\u00e9', `?x=${'q'.repeat(2100)}`]
const HASHES = ['', '#', '#top', '#/route?x=1', '#a%2Fb', '#\\x', '#/a/../b', '#\u200b', '#a b', `#${'h'.repeat(2100)}`]

/** Every combination: a name, a path, a query and a fragment. A few thousand targets. */
export function corpus (): string[] {
  const found: string[] = []
  for (const name of NAMES) {
    for (const path of PATHS) {
      for (const query of QUERIES) {
        for (const hash of HASHES) found.push(`${name}${path}${query}${hash}`)
      }
    }
  }
  return found
}

/** A fixed pseudo-random mix of the pieces above and some that are not addresses at all, so a run is the same every time. */
export function fuzz (count: number): string[] {
  const pieces = [...NAMES, ...PATHS, ...QUERIES, ...HASHES, '%', '%zz', '%e0%a4', '\ud800', '\u0000', '/', '?', '#', ':', '//', 'ipns://', '.eth', '\u202e']
  let seed = 20260126
  const next = (): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed }
  const found: string[] = []
  for (let n = 0; n < count; n++) {
    let text = ''
    for (let i = 0; i < 1 + next() % 6; i++) text += pieces[next() % pieces.length]
    found.push(text)
  }
  return found
}

/** The four forms of one target the gate may link, from the whole address down to its name, as the gate's own order has them. */
export function rungs (target: string): string[] {
  const match = /^((?:[A-Za-z]+:\/\/)?[^/?#]+)([^?#]*)(\?[^#]*)?(#[^]*)?$/.exec(target)
  if (match === null) return []
  const [, base = '', path = '', query = '', hash = ''] = match
  return [base + path + query + hash, base + path + query, base + path, base]
}
