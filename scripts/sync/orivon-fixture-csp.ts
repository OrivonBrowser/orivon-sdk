// The header builder of Orivon's served bundles, in the smallest form that has its shape, for the tests of the sync:
// the list of script sources a registered site's pages are served with, and the function that writes it into `script-src`.
export const CSP_SOURCE = `import { connectSrcFor, reachSourcesFor } from '../../broker/policy/connect-src.js'

/** No \`'unsafe-inline'\`: an inline script a Chrome extension writes into the page would otherwise run as the app's own code. */
const SCRIPT_SOURCES = ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] as const

export interface CspOptions {
  readonly inlineScripts?: boolean
}

function directive (name: string, sources: readonly string[]): string {
  return \`\${name} \${sources.join(' ')}\`
}

export function cspHeaderValue (connectPatterns: readonly Pattern[], securePatterns: readonly Pattern[], options: CspOptions = {}): string {
  const reach = reachSourcesFor(securePatterns).sources
  const withLocal = ["'self'", 'data:', 'blob:']
  return [
    "default-src 'self'",
    directive('script-src', options.inlineScripts === true ? [...SCRIPT_SOURCES, "'unsafe-inline'"] : SCRIPT_SOURCES),
    "style-src 'self' 'unsafe-inline'",
    directive('connect-src', [...withLocal, ...reach]),
    directive('frame-src', withLocal)
  ].join('; ')
}
`
