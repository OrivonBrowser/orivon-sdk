// A page's own `<meta http-equiv="Content-Security-Policy">`, read into directives, given sources, and written back where it
// stands. What a policy is given, and why, is the caller's: `worker-policy.ts` and `scheme-policy.ts`.
import { readPage } from '../bundle/page-read.ts'
import { applySplices } from '../bundle/page-splice.ts'
import type { Splice } from '../bundle/page-splice.ts'
import { escapeAttribute } from '../bundle/visitor.ts'
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'

/** What a list allows that is no address: it says nothing of where a thing that is not a script or a style comes from. */
const KEYWORD = /^'(?!self'$)/i
const NONE = "'none'"

interface Directive { name: string, sources: string[] }

/** A policy with what it was given, and what that is, as `<directive> <source>`; the policy as it was where that is nothing. */
export interface Widened { policy: string, added: string[] }

export interface PolicyReader {
  /** The sources of the first directive of `names` the policy holds, which is the one that decides, as the browser's own fallback does. */
  decides: (names: readonly string[]) => readonly string[] | undefined
  /**
   * Gives `source` to the directive that decides for `names`, or to a new one of the first name, with that directive's own
   * sources, where it decides for more. Not where no directive decides, or the one that does lists `source` or another of `covered`.
   * A new directive takes the keywords of the old one only with `keywords`.
   */
  allow: (names: readonly string[], source: string, covered?: readonly string[], keywords?: boolean) => void
}

/** `policy` with each source `change` gives it. */
export function widen (policy: string, change: (reader: PolicyReader) => void): Widened {
  const directives: Directive[] = policy.split(';').flatMap((part) => {
    const [name, ...sources] = part.trim().split(/[ \t\n\f\r]+/)
    return name === undefined || name === '' ? [] : [{ name, sources }]
  })
  const added: string[] = []
  const governing = (names: readonly string[]): Directive | undefined =>
    names.map((name) => directives.find((one) => one.name.toLowerCase() === name)).find((one) => one !== undefined)
  change({
    decides: (names) => governing(names)?.sources,
    allow: (names, source, covered = [source], keywords = false) => {
      const decides = governing(names)
      if (decides === undefined || decides.sources.some((one) => covered.includes(one.toLowerCase()))) return
      const name = names[0] as string
      const kept = decides.sources.filter((one) => one.toLowerCase() !== NONE)
      if (decides.name.toLowerCase() === name) decides.sources = [...kept, source]
      else directives.push({ name, sources: [...kept.filter((one) => keywords || !KEYWORD.test(one)), source] })
      added.push(`${name} ${source}`)
    }
  })
  if (added.length === 0) return { policy, added }
  return { policy: directives.map(({ name, sources }) => [name, ...sources].join(' ')).join('; '), added }
}

/** `text`, the page at `path`, with each `<meta>` policy of its own as `change` gives it back, and a hint, `say`, for each that changed. */
export function changePolicies (text: string, path: string, change: (policy: string) => Widened, say: (line: number, added: readonly string[]) => string): { text: string, findings: Finding[] } {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const source = text.slice(bom.length)
  const page = readPage(source)
  const splices: Splice[] = []
  const findings: Finding[] = []
  for (const element of page.elements) {
    if (!element.html || element.name !== 'meta' || (element.attrs.get('http-equiv') ?? '').toLowerCase() !== 'content-security-policy') continue
    const written = element.spans.get('content')
    if (written === undefined) continue
    const { policy, added } = change(element.attrs.get('content') ?? '')
    if (added.length === 0) continue
    splices.push({ from: written.start, to: written.end, text: `content="${escapeAttribute(policy)}"`, rank: 0 })
    findings.push(hint(path, say(page.lineAt(element.open?.start ?? 0), added)))
  }
  return { text: bom + applySplices(source, splices), findings }
}
