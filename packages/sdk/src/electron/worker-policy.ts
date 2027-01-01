// A page's own `<meta>` policy and the WebAssembly a plugin's program or the app's own imports run. In Electron the policy binds the page and not the main
// process, which starts the program. In Orivon both are the page: the program runs in a Worker started from a `blob:` address,
// which compiles WebAssembly under the policy of the page that started it. So the policy is widened by those two, and by no more.
import { readPage } from '../bundle/page-read.ts'
import { applySplices } from '../bundle/page-splice.ts'
import type { Splice } from '../bundle/page-splice.ts'
import { escapeAttribute } from '../bundle/visitor.ts'
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

const WASM = "'wasm-unsafe-eval'"
/** The directives that govern each, the first one a policy holds deciding, as the browser's own fallback does. */
const FOR_WORKERS = ['worker-src', 'child-src', 'script-src', 'default-src']
const FOR_SCRIPTS = ['script-src', 'default-src']
const FOR_FETCHES = ['connect-src', 'default-src']
/** What a list of scripts allows that is no address: it says nothing of where a Worker comes from. */
const KEYWORD = /^'(?!self'$)/i

interface Directive { name: string, sources: string[] }

const directivesOf = (policy: string): Directive[] => policy.split(';').flatMap((part) => {
  const [name, ...sources] = part.trim().split(/[ \t\n\f\r]+/)
  return name === undefined || name === '' ? [] : [{ name, sources }]
})

/** `policy` with what the program needs, and what that added; the policy as it was where it needs nothing. */
export function widened (policy: string, { workers = true, fetches = false }: { workers?: boolean, fetches?: boolean } = {}): { policy: string, added: string[] } {
  const directives = directivesOf(policy)
  const governing = (names: readonly string[]): Directive | undefined =>
    names.map((name) => directives.find((one) => one.name.toLowerCase() === name)).find((one) => one !== undefined)
  const added: string[] = []
  /** Gives `source` to the directive that decides, or to a new one with that directive's own sources where it decides for more. */
  const allow = (names: readonly string[], source: string, covered: readonly string[]): void => {
    const decides = governing(names)
    if (decides === undefined || decides.sources.some((one) => covered.includes(one.toLowerCase()))) return
    const name = names[0] as string
    const kept = decides.sources.filter((one) => one.toLowerCase() !== "'none'")
    if (decides.name.toLowerCase() === name) decides.sources = [...kept, source]
    else directives.push({ name, sources: [...kept.filter((one) => source === WASM || !KEYWORD.test(one)), source] })
    added.push(`${name} ${source}`)
  }
  if (workers) allow(FOR_WORKERS, 'blob:', ['blob:'])
  if (fetches) allow(FOR_FETCHES, "'self'", ["'self'", '*'])
  allow(FOR_SCRIPTS, WASM, [WASM, "'unsafe-eval'"])
  if (added.length === 0) return { policy, added }
  return { policy: directives.map(({ name, sources }) => [name, ...sources].join(' ')).join('; '), added }
}

/**
 * `text`, the page at `path`, with each `<meta>` policy of its own widened for what the app's parts run: a program a plugin starts
 * in a Worker (`program`), and the WebAssembly the parts import and fetch (`imports`). A hint for each policy that was.
 */
export function letWorkerStart (text: string, path: string, { program = true, imports = false }: { program?: boolean, imports?: boolean } = {}): { text: string, findings: Finding[] } {
  if (!program && !imports) return { text, findings: [] }
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const source = text.slice(bom.length)
  const page = readPage(source)
  const splices: Splice[] = []
  const findings: Finding[] = []
  for (const element of page.elements) {
    if (!element.html || element.name !== 'meta' || (element.attrs.get('http-equiv') ?? '').toLowerCase() !== 'content-security-policy') continue
    const written = element.spans.get('content')
    if (written === undefined) continue
    const { policy, added } = widened(element.attrs.get('content') ?? '', { workers: program, fetches: imports })
    if (added.length === 0) continue
    splices.push({ from: written.start, to: written.end, text: `content="${escapeAttribute(policy)}"`, rank: 0 })
    findings.push(hint(path, (program ? words.programPagePolicy : words.electronWasmPagePolicy)(page.lineAt(element.open?.start ?? 0), added)))
  }
  return { text: bom + applySplices(source, splices), findings }
}
