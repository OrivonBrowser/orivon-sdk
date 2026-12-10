// What detection reads from a project's source and what it concludes: each use of a module, the permission rows and
// warnings printed from them, and the capabilities they imply.
import type { Capabilities } from '@orivon/contracts'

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

export interface Detection { uses: Use[], rows: PermissionRow[], capabilities: Capabilities, warnings: DetectionWarning[] }
