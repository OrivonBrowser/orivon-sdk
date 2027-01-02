// A page's own `<meta>` policy and the WebAssembly a plugin's program or the app's own imports run. In Electron the policy binds the page and not the main
// process, which starts the program. In Orivon both are the page: the program runs in a Worker started from a `blob:` address,
// which compiles WebAssembly under the policy of the page that started it. So the policy is widened by those two, and by no more.
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { changePolicies, widen } from './meta-policy.ts'
import type { Widened } from './meta-policy.ts'

const WASM = "'wasm-unsafe-eval'"
/** The directives that govern a worker's script, in the order a browser falls back through them. */
export const FOR_WORKERS = ['worker-src', 'child-src', 'script-src', 'default-src']
const FOR_SCRIPTS = ['script-src', 'default-src']
const FOR_FETCHES = ['connect-src', 'default-src']

/** `policy` with what the program needs, and what that added; the policy as it was where it needs nothing. */
export const widened = (policy: string, { workers = true, fetches = false }: { workers?: boolean, fetches?: boolean } = {}): Widened => widen(policy, ({ allow }) => {
  if (workers) allow(FOR_WORKERS, 'blob:')
  if (fetches) allow(FOR_FETCHES, "'self'", ["'self'", '*'])
  allow(FOR_SCRIPTS, WASM, [WASM, "'unsafe-eval'"], true)
})

/**
 * `text`, the page at `path`, with each `<meta>` policy of its own widened for what the app's parts run: a program a plugin starts
 * in a Worker (`program`), and the WebAssembly the parts import and fetch (`imports`). A hint for each policy that was.
 */
export function letWorkerStart (text: string, path: string, { program = true, imports = false }: { program?: boolean, imports?: boolean } = {}): { text: string, findings: Finding[] } {
  if (!program && !imports) return { text, findings: [] }
  return changePolicies(text, path, (policy) => widened(policy, { workers: program, fetches: imports }), program ? words.programPagePolicy : words.electronWasmPagePolicy)
}
