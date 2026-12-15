// A page whose one script is `main.js`, read as `start` and `build` read it: what the tests of detection's rules share.
import { detect } from '../src/detect/index.ts'
import type { Detection } from '../src/detect/types.ts'
import { projectOf } from './adapter-support.ts'

/** The site of plain pages with `main` for its script, and `more` files beside it; `config` replaces `orivon.json`. */
export function siteFiles (main: string, more: Readonly<Record<string, string>> = {}, config = '{ "framework": "html" }\n'): Record<string, string> {
  return {
    'orivon.json': config,
    'package.json': '{ "name": "acme-notes", "version": "1.0.0" }\n',
    'index.html': '<!doctype html>\n<html><body><script type="module" src="./main.js"></script></body></html>\n',
    'main.js': main,
    ...more
  }
}

export interface Read {
  detection: Detection
  /** `permission value file:line`, in the order the block prints them. */
  rows: string[]
  /** `kind file:line`. */
  warnings: string[]
}

/** What detection finds in the site `siteFiles` makes. */
export async function readSite (main: string, more: Readonly<Record<string, string>> = {}, config?: string): Promise<Read> {
  const detection = await detect(projectOf(siteFiles(main, more, config)))
  return {
    detection,
    rows: detection.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`),
    warnings: detection.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)}`)
  }
}
