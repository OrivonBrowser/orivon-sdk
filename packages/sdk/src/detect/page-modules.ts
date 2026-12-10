// The modules of a SvelteKit or a Next project that run in the page, which detection starts from. SvelteKit: the files of
// its routes that it loads in the browser (a page, a layout, an error page, and a page's or a layout's universal `load`) and
// its hooks of the page (`src/hooks.client`, and the universal `src/hooks`); never a `+server` endpoint or a `.server` file,
// which run on the server alone. Next: each module of the project that opens with the directive 'use client', the boundary
// below which Next ships code to the page. A server component and what only it imports run at build time, never in the page.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

/** A route file SvelteKit loads in the page: `+page.svelte`, `+layout.ts`, `+page@.svelte`; never `+server.ts` or `+page.server.ts`. */
const ROUTE = /^\+(?:page|layout|error)(?:@[^.]*)?\.(?:svelte|js|ts)$/
const HOOKS = ['hooks.client', 'hooks'].flatMap((name) => [`${name}.ts`, `${name}.js`])
const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/i

/** Every file under `dir`, in order, leaving out `node_modules`, a hidden folder and each folder of `skipped`. */
function filesUnder (dir: string, skipped: ReadonlySet<string> = new Set()): string[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (!entry.isDirectory()) return entry.isFile() ? [path] : []
    return entry.name.startsWith('.') || entry.name === 'node_modules' || skipped.has(resolve(path)) ? [] : filesUnder(path, skipped)
  })
}

/** The modules of the SvelteKit project in `dir` that run in the page. */
export function svelteKitModules (dir: string): string[] {
  const routes = join(dir, 'src', 'routes')
  const fromRoutes = existsSync(routes) ? filesUnder(routes).filter((file) => ROUTE.test(basename(file))) : []
  return [...fromRoutes, ...HOOKS.map((name) => join(dir, 'src', name)).filter((file) => existsSync(file))]
}

/** Past the spaces, line breaks and comments at `at`; `lines` false stops at a line break, and the answer then says whether one ends the line. */
function trivia (text: string, at: number, lines: boolean): { at: number, newline: boolean } {
  let index = at
  while (index < text.length) {
    const char = text[index] as string
    if (char === '\n' || char === '\r') {
      if (!lines) return { at: index, newline: true }
      index += 1
    } else if (/\s/.test(char)) {
      index += 1
    } else if (text.startsWith('//', index)) {
      if (!lines) return { at: index, newline: true }
      const end = text.indexOf('\n', index)
      index = end === -1 ? text.length : end
    } else if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2)
      if (!lines && text.slice(index, end).includes('\n')) return { at: index, newline: true }
      index = end === -1 ? text.length : end + 2
    } else {
      break
    }
  }
  return { at: index, newline: index >= text.length }
}

/** Whether the module `text` opens with the directive 'use client': a string standing alone as a statement, before any other statement but directives. */
export function opensWithUseClient (text: string): boolean {
  let index = text.startsWith('#!') ? text.indexOf('\n') + 1 : text.charCodeAt(0) === 0xfeff ? 1 : 0
  for (;;) {
    index = trivia(text, index, true).at
    const quote = text[index]
    if (quote !== '"' && quote !== '\'') return false
    const end = text.indexOf(quote, index + 1)
    if (end === -1 || text.slice(index + 1, end).includes('\n')) return false
    const directive = text.slice(index + 1, end)
    const after = trivia(text, end + 1, false)
    if (text[after.at] === ';') index = after.at + 1
    else if (after.newline) index = after.at
    else return false
    if (directive === 'use client') return true
  }
}

/** The modules of the Next project in `dir` that open a 'use client' boundary, leaving out the build's output folders `outputs`. */
export function clientModules (dir: string, outputs: readonly string[]): string[] {
  const skipped = new Set(outputs.map((folder) => resolve(dir, folder)))
  return filesUnder(dir, skipped).filter((file) => {
    if (!CODE.test(file) || file.endsWith('.d.ts')) return false
    const text = readFileSync(file, 'utf8')
    return text.includes('use client') && opensWithUseClient(text)
  })
}
