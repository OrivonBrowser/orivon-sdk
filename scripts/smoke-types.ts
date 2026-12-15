// The types of a framework template's project, as the smoke reads them (`smoke-web3site.ts`): the framework's own type check, and
// `orivon` as the Orivon functions page imports it. The page says to import `orivon` from orivon-sdk, which brings its types: its
// first example goes into the page's component as a reader pastes it, import included, and the type check the project runs must
// pass. The project's `orivon-sdk` is the smoke's local stand-in, so before the check the stand-in is given the types of the
// published package: its entry (`index.d.ts` of `packages/orivon-sdk`, with `@orivon/site`'s types beside it), `orivon-sdk/globals`,
// which is `globals.d.ts` of the same folder, and `orivon-sdk/types/electron`, with beside them the declarations of
// `@orivon/contracts` as a release compiles them (`build-packages.ts`). The sources of `@orivon/contracts` name their own files by
// `.ts`, which a project whose compiler does not allow it (Next.js) refuses (TS5097).
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { relocateReferences, rewriteSpecifiers } from './build-packages.ts'
import { readPageFrom } from './docs-page-extract.ts'
import { REPO_ROOT, walk } from './lib.ts'

/** The type check a framework's project runs on its own files, from its `node_modules`: `tsc` reads no `.vue` or `.svelte` file. */
const TYPE_CHECK: Readonly<Record<string, readonly string[]>> = {
  vue: ['vue-tsc/bin/vue-tsc.js', '--noEmit', '-p', '.'],
  svelte: ['svelte-check/bin/svelte-check', '--tsconfig', './tsconfig.json', '--fail-on-warnings']
}
const TSC = ['typescript/bin/tsc', '--noEmit', '-p', '.']
const SYNCED_DOCS = join(REPO_ROOT, 'packages', 'sdk', 'tests', 'synced-docs')
const CONTRACTS = join(REPO_ROOT, 'packages', 'contracts')
const SITE_TYPES = join(REPO_ROOT, 'packages', 'site', 'src', 'index.d.ts')
/** The files of the types a project imports or names, in `packages/orivon-sdk` as in the stand-in. */
const TYPE_FILES = ['index.d.ts', 'globals.d.ts', 'types/electron.d.ts']
/** What the stand-in's package.json gives `orivon-sdk`, `orivon-sdk/globals` and `orivon-sdk/types/electron`, as the published package's does, for the types. */
export const TYPES_EXPORTS = { '.': { types: './index.d.ts' }, './globals': { types: './globals.d.ts' }, './types/electron': { types: './types/electron.d.ts' } }

/** What the type check of `framework`'s project in `project` printed when it failed, at most its last six lines; undefined when it passed. */
export function typeCheck (project: string, framework: string, env: NodeJS.ProcessEnv): string | undefined {
  const [checker = '', ...flags] = TYPE_CHECK[framework] ?? TSC
  const checked = spawnSync(process.execPath, [join(project, 'node_modules', checker), ...flags], { cwd: project, encoding: 'utf8', env })
  if (checked.status === 0) return undefined
  return `${checker.split('/')[0] as string} ended with exit ${String(checked.status)}: ${`${checked.stdout}${checked.stderr}`.trim().split('\n').slice(-6).join(' | ')}`
}

/**
 * The types a project imports or names in the stand-in package at `standIn`: the package's own `index.d.ts`, `globals.d.ts` and
 * `types/electron.d.ts`, `@orivon/site`'s types, which the entry re-exports, and `@orivon/contracts`, in the stand-in's `node_modules`,
 * emitted as the release emits it. Written once the project is installed, so no install reads it.
 */
export async function standInTypes (standIn: string): Promise<string | undefined> {
  const into = join(standIn, 'node_modules', '@orivon', 'contracts')
  const program = ts.createProgram([join(CONTRACTS, 'index.ts')], {
    declaration: true,
    emitDeclarationOnly: true,
    outDir: into,
    rootDir: CONTRACTS,
    allowImportingTsExtensions: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: [],
    strict: true,
    skipLibCheck: true
  })
  const emitted = program.emit()
  const said = ts.getPreEmitDiagnostics(program).concat(emitted.diagnostics).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '))
  if (emitted.emitSkipped || said.length > 0) return `the declarations of @orivon/contracts for the stand-in of orivon-sdk were not emitted: ${said.slice(0, 4).join(' | ')}`
  for (const file of (await walk(into)).filter((name) => name.endsWith('.d.ts'))) {
    const path = join(into, file)
    writeFileSync(path, rewriteSpecifiers(relocateReferences(path, readFileSync(path, 'utf8'))))
  }
  writeFileSync(join(into, 'package.json'), `${JSON.stringify({ name: '@orivon/contracts', private: true, type: 'module', exports: { '.': { types: './index.d.ts' } } }, null, 2)}\n`)
  const site = join(standIn, 'node_modules', '@orivon', 'site')
  mkdirSync(site, { recursive: true })
  copyFileSync(SITE_TYPES, join(site, 'index.d.ts'))
  writeFileSync(join(site, 'package.json'), `${JSON.stringify({ name: '@orivon/site', private: true, type: 'module', exports: { '.': { types: './index.d.ts' } } }, null, 2)}\n`)
  for (const file of TYPE_FILES) {
    mkdirSync(dirname(join(standIn, file)), { recursive: true })
    copyFileSync(join(REPO_ROOT, 'packages', 'orivon-sdk', file), join(standIn, file))
  }
  return undefined
}

/**
 * The first example of the Orivon functions page in the page file `page` of the project in `project`, import included, and the
 * stand-in at `standIn` given the types of the package: what stops the project's own type check from passing.
 */
export async function orivonProblems (project: string, framework: string, page: string, standIn: string, env: NodeJS.ProcessEnv): Promise<string[]> {
  const example = await orivonExample()
  if (example === undefined) return ['the Orivon functions page holds no example that calls orivon']
  const typed = await standInTypes(standIn)
  if (typed !== undefined) return [typed]
  writeFileSync(join(project, page), inComponent(framework, example))
  const failed = typeCheck(project, framework, env)
  return failed === undefined ? [] : [`the first example of the Orivon functions page in ${page}, as the page writes it: ${failed}`]
}

/** The first example of the Orivon functions page that calls `orivon`, as the synced page holds it. */
export async function orivonExample (): Promise<string | undefined> {
  const page = await readPageFrom(SYNCED_DOCS, 'orivon-functions')
  return page.fences.find((fence) => fence.lang === 'ts' && /\borivon\./.test(fence.body))?.body
}

/** The names the page's examples leave to the reader, as the parameter each becomes and the value the component passes for it. */
const LEFT_TO_THE_READER: Readonly<Record<string, readonly [string, string]>> = {
  cid: ['string', "'bafkqaaa'"],
  onionAddress: ['string', "''"],
  torIntegration: ['object', '{}'],
  showWarning: ['(text: string) => void', '() => {}'],
  showMessage: ['(text: string) => void', '() => {}']
}

/**
 * `code` as the body of an async function of the page component of `framework`, which a button calls; the imports the example starts
 * with stay at the top of the file, where a reader puts them. The names the example leaves to the reader are the function's
 * parameters, and what it declares is returned, so a compiler that refuses an unused name reads every one.
 */
export function inComponent (framework: string, example: string): string {
  const imports = example.split('\n').filter((line) => /^import /.test(line))
  const code = example.split('\n').filter((line) => !/^import /.test(line)).join('\n').replace(/^\n+/, '')
  const declared = [...new Set([...code.matchAll(/^(?:const|let|var) (\w+)/gm)].map((match) => match[1] as string))]
  const left = Object.entries(LEFT_TO_THE_READER).filter(([name]) => new RegExp(`\\b${name}\\b`).test(code))
  const head = `async function example(${left.map(([name, [type]]) => `${name}: ${type}`).join(', ')}) {`
  const call = `example(${left.map(([, [, value]]) => value).join(', ')})`
  const body = [head, ...code.trimEnd().split('\n').map((line) => (line === '' ? '' : `  ${line}`)), `  return [${declared.join(', ')}]`, '}']
  const note = '// The first example of the Orivon functions page, as a reader pastes it into a component, its import first.'
  const top = imports.length === 0 ? [] : [...imports, '']
  if (framework === 'vue') return [note.replace('//', '<!--').concat(' -->'), '<script setup lang="ts">', ...top, ...body, '</script>', '', '<template>', `  <button @click="${call}">Run</button>`, '</template>', ''].join('\n')
  if (framework === 'svelte') return [note.replace('//', '<!--').concat(' -->'), '<script lang="ts">', ...[...top, ...body].map((line) => (line === '' ? '' : `  ${line}`)), '</script>', '', `<button onclick={() => ${call}}>Run</button>`, ''].join('\n')
  const component = [...body.map((line) => (line === '' ? '' : `  ${line}`)), '', `  return <button onClick={() => { void ${call} }}>Run</button>`]
  return [...(framework === 'next' ? ["'use client'", ''] : []), note, ...top, `export default function ${framework === 'next' ? 'Page' : 'App'}() {`, ...component, '}', ''].join('\n')
}
