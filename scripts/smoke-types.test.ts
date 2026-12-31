import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { TYPES_EXPORTS, inComponent, orivonExample, standInTypes } from './smoke-types.ts'

vi.setConfig({ testTimeout: 300_000 })

const TSC = join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc')
const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

/** The types of orivon-sdk the React template names in `types` of its tsconfig.json, as the Vue and Svelte templates do. */
const TEMPLATE_TYPES = (JSON.parse(readFileSync(join(REPO_ROOT, 'templates', 'web3site-react', 'tsconfig.json'), 'utf8')) as { compilerOptions: { types: string[] } }).compilerOptions.types.filter((name) => name.startsWith('orivon-sdk/'))

/**
 * A project whose `orivon-sdk` is the smoke's stand-in, compiled as Next.js compiles: no `.ts` specifier allowed. Its page is the
 * Orivon functions page's first example in a component, and a module imports from `electron`, which the project does not install;
 * `named` is how the project names the types, if it does: as the Vite templates do, or as the Next.js one does.
 */
async function compiled (named: 'types' | 'reference' | 'nothing'): Promise<{ status: number | null, said: string }> {
  const root = mkdtempSync(join(tmpdir(), 'smoke-types-'))
  roots.push(root)
  const standIn = join(root, 'orivon-sdk')
  mkdirSync(standIn)
  writeFileSync(join(standIn, 'package.json'), JSON.stringify({ name: 'orivon-sdk', private: true, type: 'module', exports: TYPES_EXPORTS }))
  expect(await standInTypes(standIn)).toBeUndefined()
  const project = join(root, 'web3site')
  mkdirSync(join(project, 'node_modules'), { recursive: true })
  symlinkSync(standIn, join(project, 'node_modules', 'orivon-sdk'), 'junction')
  writeFileSync(join(project, 'page.tsx'), inComponent('next', await orivonExample() ?? ''))
  writeFileSync(join(project, 'copy.ts'), "import { clipboard } from 'electron'\n\nexport const copy = (text: string): void => { clipboard.writeText(text) }\n")
  // The JSX of the component reads as any element: the types of React are no part of what is checked here.
  writeFileSync(join(project, 'jsx.d.ts'), 'declare namespace JSX { interface IntrinsicElements { [name: string]: unknown } }\n')
  if (named === 'reference') writeFileSync(join(project, 'orivon-env.d.ts'), readFileSync(join(REPO_ROOT, 'templates', 'web3site-next', 'orivon-env.d.ts'), 'utf8'))
  const options = { strict: true, noEmit: true, noUnusedLocals: true, noUnusedParameters: true, jsx: 'preserve', module: 'esnext', moduleResolution: 'bundler', target: 'ES2022', lib: ['dom', 'esnext'], skipLibCheck: true, ...(named === 'types' ? { types: TEMPLATE_TYPES } : { types: [] }) }
  writeFileSync(join(project, 'tsconfig.json'), JSON.stringify({ compilerOptions: options, include: ['**/*.ts', '**/*.tsx'], exclude: ['node_modules'] }))
  const ran = spawnSync(process.execPath, [TSC, '-p', '.'], { cwd: project, encoding: 'utf8' })
  return { status: ran.status, said: `${ran.stdout}${ran.stderr}`.trim() }
}

describe('orivon in a framework template, as the smoke checks it', () => {
  it('takes the first example of the Orivon functions page that calls orivon, its import first', async () => {
    const example = await orivonExample()
    expect(example).toMatch(/^import \{ orivon \} from 'orivon-sdk'\n\n/)
    expect(example).toContain("await orivon.fetch('docs.orivonstack.eth')")
  })

  it('puts the example in the page component of each framework, its import at the top of the file, its free names as parameters and what it declares returned', () => {
    const code = "import { orivon } from 'orivon-sdk'\n\nconst page = await orivon.fetch(`ipfs://${cid}/x`)\nconsole.log(page)\n"
    const react = inComponent('react', code)
    expect(react).toMatch(/^\/\/ [^\n]*\nimport \{ orivon \} from 'orivon-sdk'\n\nexport default function App\(\) \{/)
    expect(react).toContain('export default function App() {')
    expect(react).toContain('  async function example(cid: string) {\n    const page = await orivon.fetch(`ipfs://${cid}/x`)\n    console.log(page)\n    return [page]\n  }')
    expect(react).toContain("return <button onClick={() => { void example('bafkqaaa') }}>Run</button>")
    expect(inComponent('next', code)).toMatch(/^'use client'\n\n\/\/ [^\n]*\nimport \{ orivon \} from 'orivon-sdk'\n\nexport default function Page\(\) \{/)
    const vue = inComponent('vue', code)
    expect(vue).toContain("<script setup lang=\"ts\">\nimport { orivon } from 'orivon-sdk'\n\nasync function example(cid: string) {")
    expect(vue).toContain(`<button @click="example('bafkqaaa')">Run</button>`)
    const svelte = inComponent('svelte', code)
    expect(svelte).toContain("<script lang=\"ts\">\n  import { orivon } from 'orivon-sdk'\n\n  async function example(cid: string) {")
    expect(svelte).toContain(`<button onclick={() => example('bafkqaaa')}>Run</button>`)
    for (const text of [react, vue, svelte]) expect(text.split('example(')[1]).not.toContain('import ')
  })

  it('gives the stand-in orivon-sdk, orivon-sdk/globals and orivon-sdk/types/electron as the published package has them: the import types orivon in a project that names nothing, and electron is typed where a project names it as the templates do, under the settings of Next.js', async () => {
    expect(TEMPLATE_TYPES).toEqual(['orivon-sdk/globals', 'orivon-sdk/types/electron'])
    const bare = await compiled('nothing')
    expect(bare.status).not.toBe(0)
    expect(bare.said).not.toContain("'orivon'")
    expect(bare.said).toContain("Cannot find module 'electron'")
    expect(await compiled('types')).toEqual({ status: 0, said: '' })
    expect(await compiled('reference')).toEqual({ status: 0, said: '' })
  })
})
