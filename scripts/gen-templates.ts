// `npm run generate:templates`: the JavaScript twin of each framework template written in TypeScript. `templates/<name>/` is the
// one a developer's choice of TypeScript writes and the one edited here; `templates/<name>-js/` is the same project in JavaScript,
// made from it: each `.ts` and `.tsx` file with its types taken out (`strip-types.ts`), and each script block of a `.vue` or
// `.svelte` component, `index.html` loading the JavaScript entry, `package.json` without TypeScript, the type packages and the
// type checkers of Vue and Svelte, no `tsconfig.json`, and the CID `smoke.jsCid` names where the twin packs to other bytes. The
// desktop shell in `desktop/` is twinned the same way, and the script of its `package.json` names the JavaScript configuration.
// `npm run check:templates` holds the twins to it.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'
import { javascriptName, stripComponentTypes, stripTypes } from './strip-types.ts'

export const TEMPLATES_DIR = 'templates'
/** What `kind` a template.json gives a template that has a build and is written in TypeScript. */
const FRAMEWORK_KIND = 'web3site'
export const TWIN_SUFFIX = '-js'
/** The files of a TypeScript project a JavaScript one has no use for. */
const TYPESCRIPT_ONLY = new Set(['tsconfig.json'])
/** TypeScript, the type packages, and the checkers that read `.vue` and `.svelte` files with it. */
const TYPE_PACKAGE = /^(?:typescript|@types\/.+|vue-tsc|svelte-check)$/
const DEPENDENCY_LISTS = ['dependencies', 'devDependencies'] as const

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const jsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/** The framework templates written in TypeScript under `root`: each folder whose template.json says kind `web3site` and lang `ts`. */
export function typescriptTemplates (root: string = REPO_ROOT): string[] {
  const folder = join(root, TEMPLATES_DIR)
  let names: string[]
  try {
    names = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
  return names.filter((name) => {
    try {
      const meta: unknown = JSON.parse(readFileSync(join(folder, name, 'template.json'), 'utf8'))
      return isRecord(meta) && meta['kind'] === FRAMEWORK_KIND && meta['lang'] === 'ts'
    } catch {
      return false
    }
  }).sort()
}

/** Every file under `dir`, as forward-slash paths from it, in order. */
export function filesOf (dir: string, at = ''): string[] {
  const found: string[] = []
  for (const entry of readdirSync(join(dir, at), { withFileTypes: true })) {
    const path = at === '' ? entry.name : `${at}/${entry.name}`
    if (entry.isDirectory()) found.push(...filesOf(dir, path))
    else if (entry.isFile()) found.push(path)
  }
  return found.sort()
}

/** The one file of the twin that `path` of the TypeScript template `name` becomes, as path and text; undefined for a file the twin leaves out. */
export function twinFile (name: string, path: string, text: string): { path: string, text: string } | undefined {
  const file = path.slice(path.lastIndexOf('/') + 1)
  if (TYPESCRIPT_ONLY.has(file)) return undefined
  if (path === 'template.json') {
    const meta = JSON.parse(text) as Record<string, unknown>
    const page = typeof meta['page'] === 'string' ? { page: javascriptName(meta['page']) } : {}
    // A twin that packs to other bytes (a Vue component in TypeScript compiles through `defineComponent`) has its own CID.
    const { jsCid, jsOtherCids, ...smoke } = isRecord(meta['smoke']) ? meta['smoke'] : {}
    const { otherCids, ...own } = smoke
    const frozen = isRecord(meta['smoke']) ? { smoke: typeof jsCid === 'string' ? { ...own, cid: jsCid, ...(jsOtherCids === undefined ? {} : { otherCids: jsOtherCids }) } : smoke } : {}
    return { path, text: jsonText({ ...meta, name: `${name}${TWIN_SUFFIX}`, lang: 'js', ...page, ...frozen }) }
  }
  if (path === 'smoke.test.ts') return { path, text: text.replaceAll(`'${name}'`, `'${name}${TWIN_SUFFIX}'`) }
  if (path === 'package.json') {
    const pkg = JSON.parse(text) as Record<string, unknown>
    for (const list of DEPENDENCY_LISTS) {
      const deps = pkg[list]
      if (!isRecord(deps)) continue
      pkg[list] = Object.fromEntries(Object.entries(deps).filter(([dependency]) => !TYPE_PACKAGE.test(dependency)))
    }
    return { path, text: jsonText(pkg) }
  }
  // A part of package.json a template keeps in a folder of its own (the desktop shell's): a script there names a file beside it, which the twin has in JavaScript.
  if (file === 'package.json') {
    const pkg = JSON.parse(text) as Record<string, unknown>
    const scripts = pkg['scripts']
    if (isRecord(scripts)) pkg['scripts'] = Object.fromEntries(Object.entries(scripts).map(([script, command]) => [script, typeof command === 'string' ? command.replace(/[\w./-]+\.(?:tsx|ts|mts|cts)\b/g, javascriptName) : command]))
    return { path, text: jsonText(pkg) }
  }
  if (/\.(?:tsx|ts|mts|cts)$/.test(path) && !path.endsWith('.d.ts')) return { path: javascriptName(path), text: stripTypes(text, path) }
  if (/\.(?:vue|svelte)$/.test(path)) return { path, text: stripComponentTypes(text, path) }
  if (path.endsWith('.html')) return { path, text: text.replace(/(<script\b[^>]*\bsrc="\.?\/[^"]*?)\.(tsx|ts)"/g, (_whole, start: string, ext: string) => `${start}.${ext === 'tsx' ? 'jsx' : 'js'}"`) }
  return { path, text }
}

/** The files of the twin of the TypeScript template `name` under `root`: path (from the twin's folder) to text. */
export function twinFiles (name: string, root: string = REPO_ROOT): Record<string, string> {
  const source = join(root, TEMPLATES_DIR, name)
  const files: Record<string, string> = {}
  for (const path of filesOf(source)) {
    const made = twinFile(name, path, readFileSync(join(source, path), 'utf8'))
    if (made !== undefined) files[made.path] = made.text
  }
  return files
}

/** Writes every twin under `root`, removing what a twin held that its template no longer makes; the twins written. */
export function generateTemplates (root: string = REPO_ROOT): string[] {
  const written: string[] = []
  for (const name of typescriptTemplates(root)) {
    const twin = join(root, TEMPLATES_DIR, `${name}${TWIN_SUFFIX}`)
    rmSync(twin, { recursive: true, force: true })
    for (const [path, text] of Object.entries(twinFiles(name, root))) {
      mkdirSync(dirname(join(twin, path)), { recursive: true })
      writeFileSync(join(twin, path), text)
    }
    written.push(`${TEMPLATES_DIR}/${name}${TWIN_SUFFIX}`)
  }
  return written
}

if (isInvokedDirectly(import.meta.url)) {
  for (const twin of generateTemplates()) process.stdout.write(`generate:templates: wrote ${twin}/\n`)
}
