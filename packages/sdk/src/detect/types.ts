// What detection reads from a project's source and what it concludes: each use of a module, the permission rows and
// warnings printed from them, and the capabilities they imply.
import type { Capabilities } from 'orivon-contracts'

/** A value folded from source: an argument written out as a literal. */
export type Literal = string | number | boolean | null | Literal[] | { [key: string]: Literal }

export interface Use {
  /** `fs`, `net`, `electron`, `web` (page APIs) or `orivon`. */
  module: string
  /** `readFileSync`, `session.setProxy` or `fetch`; `null` for a bare import. */
  member: string | null
  /** The folded literals; `null` where an argument is not a literal. */
  args: Literal[]
  /** Project-relative, posix. */
  file: string
  line: number
  column: number
  /** `false` inside `node_modules`. */
  own: boolean
  package: string | null
  role: 'page' | 'main' | 'preload' | 'process'
}

export interface PermissionRow { permission: string, value: string | null, reads: string, file: string, line: number }

export interface DetectionWarning { kind: 'host' | 'port' | 'built-address' | 'network-reach' | 'webview' | 'quota' | 'not-declared', text: string, file: string, line: number }

/** A script the page's own code starts with `child_process.fork` that detection read, which `build` and `start` bundle for Orivon. */
export interface ForkedScript {
  /** The script's own file, from the project folder, posix. */
  file: string
  /** The address the fork writes for it on the site, from the site's root with no slash first and as the site serves it; null where the fork names the file beside the code (`new URL('./child.js', import.meta.url)`), whose address the bundler that ships it chooses. */
  address: string | null
  /** The first fork that starts it, from the project folder: the file and the line. */
  fork: { file: string, line: number }
}

/** What detection found; `forks` is there only where the page's code starts a script it read, and `worklet`, a place from the project folder, only where it may make an audio worklet from text. */
export interface Detection { uses: Use[], rows: PermissionRow[], capabilities: Capabilities, warnings: DetectionWarning[], forks?: ForkedScript[], worklet?: { file: string, line: number } }
