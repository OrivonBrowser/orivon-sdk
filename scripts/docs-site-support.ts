// What the specs of the two pages about a site share: a small project written to a temporary folder, `check` run over it through the
// executable, the pages of docs/ read as text, and the tables, code blocks and headings of a page read as data.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { REPO_ROOT } from './lib.ts'

const EXECUTABLE = join(REPO_ROOT, 'packages/sdk/bin/orivon-sdk.js')

export const read = (path: string): Promise<string> => readFile(join(REPO_ROOT, path), 'utf8')
export const page = (name: string): Promise<string> => read(`docs/${name}.md`)

/** The section of a page that starts at `## <title>`, up to the next `## `, or an empty text when there is none. */
export function section (text: string, title: string): string {
  const start = text.indexOf(`\n## ${title}\n`)
  if (start === -1) return ''
  const end = text.indexOf('\n## ', start + 1)
  return text.slice(start, end === -1 ? undefined : end)
}

/** The cells of each row of the first table of `text`, with the header and the rule line left out. */
export function rows (text: string): string[][] {
  const lines = text.split('\n')
  const first = lines.findIndex((line) => line.startsWith('|'))
  const table: string[] = []
  for (const line of lines.slice(first)) {
    if (!line.startsWith('|')) break
    table.push(line)
  }
  return table.slice(2).map((line) => line.slice(1, -1).split(' | ').map((cell) => cell.trim()))
}

/** A cell that is one inline code span, without its backticks. */
export const code = (cell: string | undefined): string => (cell ?? '').replace(/^`|`$/g, '')

/** The text of each fenced code block of `text`, with its language (empty for a bare fence). */
export function fences (text: string): { lang: string, body: string }[] {
  return [...text.matchAll(/```(\w*)\n([\s\S]*?)\n```/g)].map((match) => ({ lang: match[1] as string, body: match[2] as string }))
}

/** The anchors a page's headings give, as the hosting site writes them. */
export const anchorsOf = (text: string): string[] => [...text.matchAll(/^#{1,6} (.+)$/gm)].map((match) => (match[1] as string).toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/ /g, '-'))

export const MANIFEST = '.well-known/orivon.json'

/** A page of a site: the link to the manifest on line 4, `head` from line 5, then `body` once the body opens. */
export const sitePage = (head = '', body = ''): string => `<!doctype html>\n<html>\n<head>\n<link rel="orivon-manifest" href="${MANIFEST}">\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`

export interface Ran {
  code: number
  out: string[]
}

export interface ProjectOptions {
  capabilities?: object
  /** The members of `orivon-sdk.json`; the visitor page is off unless it says otherwise. */
  config?: object
  /** Members of the manifest that replace the defaults. */
  manifest?: object
  /** Leave `assets` out, so that every file of the site but its page is one `hash` has not declared. */
  unlisted?: boolean
}

const folders: string[] = []

/** Removes every project made so far. */
export function cleanUp (): void {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
}

/**
 * Writes a project and runs `orivon-sdk check` in it. A key of `files` is a file of `site/`, or of the project when it starts with a slash;
 * the manifest lists the files of the site as `hash` would.
 */
export async function runCheck (files: Readonly<Record<string, string>>, options: ProjectOptions = {}): Promise<Ran> {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-docs-'))
  folders.push(root)
  const inSite = Object.keys(files).filter((name) => !name.startsWith('/'))
  const assets = options.unlisted === true ? [] : inSite.filter((name) => name !== 'index.html' && !name.startsWith('.')).sort()
  const manifest = { orivonApiVersion: 0, id: 'com.acme.shop', name: 'Acme shop', version: '0.1.0', entry: 'index.html', capabilities: options.capabilities ?? {}, ...(assets.length === 0 ? {} : { assets }), ...options.manifest }
  const all: Record<string, string> = {
    'orivon-sdk.json': JSON.stringify(options.config ?? { sdk: 1, gate: 'off' }),
    [`site/${MANIFEST}`]: JSON.stringify(manifest),
    ...Object.fromEntries(Object.entries(files).map(([name, text]) => [name.startsWith('/') ? name.slice(1) : `site/${name}`, text]))
  }
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return await run(root, ['check'])
}

/** The lines `build --no-run` and then `check` printed over a project whose output folder holds `dist`; the project's configuration is the build's, with `config`. */
export async function runBuilt (dist: Readonly<Record<string, string>>, config: object = {}): Promise<{ built: Ran, checked: Ran }> {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-docs-'))
  folders.push(root)
  const manifest = { orivonApiVersion: 0, id: 'com.acme.shop', name: 'Acme shop', version: '0.1.0', entry: 'index.html', capabilities: {} }
  const all: Record<string, string> = {
    'orivon-sdk.json': JSON.stringify({ sdk: 1, build: { command: 'true', output: 'dist' }, ...config }),
    'orivon.json': JSON.stringify(manifest),
    ...Object.fromEntries(Object.entries(dist).map(([name, text]) => [`dist/${name}`, text]))
  }
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const built = await run(root, ['build', '--no-run'])
  return { built, checked: await run(root, ['check']) }
}

/** Runs the executable of the SDK in `cwd` and collects its lines: the standard output's as printed, the standard error's marked. */
function run (cwd: string, argv: string[]): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [EXECUTABLE, ...argv], { cwd, env: { PATH: '', NO_COLOR: '1' } })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString() })
    child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString() })
    child.on('error', reject)
    child.on('close', (status) => {
      const lines = (text: string, mark: string): string[] => text.split('\n').filter((line) => line !== '').map((line) => `${mark}${line}`)
      resolve({ code: status ?? -1, out: [...lines(out, ''), ...lines(err, 'stderr ')] })
    })
  })
}
