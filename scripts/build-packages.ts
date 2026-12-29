// `npm run build:packages`: the five packages compiled to JavaScript and declarations in `dist/`, the form a release
// publishes (`scripts/stage-packages.ts` lays them out), and the display of Linux programs, bundled into `dist/site-linux/`. From source the packages are TypeScript that Node runs as it is
// and their `exports` name `.ts` files, which a consumer's compiler refuses (TS5097): the emit below is what settles that.
// The compiler rewrites the specifiers of the JavaScript it writes, and leaves those of the declarations alone, so the
// declarations are rewritten here.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { REPO_ROOT, isInvokedDirectly, walk } from './lib.ts'

export const BUILD_CONFIG = 'tsconfig.build.json'
export const BUILD_OUT = 'dist'
/** The bundler of the display of Linux programs, from the root, and the folder of `dist/` it fills. */
export const LINUX_BUNDLE = 'packages/site/linux/build/bundle.js'
export const LINUX_OUT = 'site-linux'

/** A relative `.ts` specifier of a declaration file, after `from`, `import(` or a bare `import`: the one TS5097 names. */
const TS_SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"'\n]*?)\.ts\2/g
/** A reference the compiler keeps in a declaration file because the source marked it `preserve`. */
const KEPT_REFERENCE = /(\/\/\/\s*<reference\s+path=)(["'])([^"'\n]*)\2(\s+preserve=["']true["']\s*\/>)/g

/** `text` of a declaration file with every relative `.ts` specifier spelled `.js`, as the file it names is emitted. */
export function rewriteSpecifiers (text: string): string {
  return text.replace(TS_SPECIFIER, (whole, lead: string, quote: string, path: string) => (path.endsWith('.d') ? whole : `${lead}${quote}${path}.js${quote}`))
}

/**
 * `text` of the declaration file at `file` with each kept reference pointed at a copy of its target beside it. The
 * compiler writes the path from the file's output place to the source's, which is a path out of the package.
 */
export function relocateReferences (file: string, text: string): string {
  return text.replace(KEPT_REFERENCE, (whole, lead: string, quote: string, path: string, tail: string) => {
    const source = resolve(dirname(file), path)
    if (!existsSync(source)) return whole
    copyFileSync(source, join(dirname(file), basename(source)))
    return `${lead}${quote}./${basename(source)}${quote}${tail}`
  })
}

export interface BuildResult {
  problems: string[]
  /** The declaration files rewritten. */
  declarations: number
}

/** Compiles the packages into `dist/` of `root` and fixes the declarations. */
export async function buildPackages (root: string = REPO_ROOT): Promise<BuildResult> {
  const out = join(root, BUILD_OUT)
  rmSync(out, { recursive: true, force: true })
  const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
  const run = spawnSync(process.execPath, [tsc, '-p', join(root, BUILD_CONFIG)], { cwd: root, encoding: 'utf8' })
  if (run.status !== 0) {
    const said = `${run.stdout}${run.stderr}`.trim()
    return { problems: [`tsc -p ${BUILD_CONFIG} failed${said === '' ? '' : `:\n${said}`}`], declarations: 0 }
  }
  let declarations = 0
  for (const file of await walk(out)) {
    if (!file.endsWith('.d.ts')) continue
    const path = join(out, file)
    const before = readFileSync(path, 'utf8')
    const after = rewriteSpecifiers(relocateReferences(path, before))
    if (after !== before) {
      writeFileSync(path, after)
      declarations += 1
    }
  }
  if (existsSync(join(root, LINUX_BUNDLE))) {
    const { bundle } = await import(pathToFileURL(join(root, LINUX_BUNDLE)).href) as { bundle: (into: string) => Promise<void> }
    try {
      await bundle(join(out, LINUX_OUT))
    } catch (error) {
      return { problems: [(error as Error).message], declarations }
    }
  }
  return { problems: [], declarations }
}

if (isInvokedDirectly(import.meta.url)) {
  const { problems, declarations } = await buildPackages()
  if (problems.length > 0) {
    process.stderr.write(`build:packages: ${problems.join('\n')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(`build:packages: ok · ${BUILD_OUT}/ written, ${String(declarations)} declaration files rewritten\n`)
  }
}
