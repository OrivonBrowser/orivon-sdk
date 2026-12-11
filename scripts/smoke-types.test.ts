import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { GLOBALS_EXPORT, inComponent, orivonExample, standInGlobals } from './smoke-types.ts'

vi.setConfig({ testTimeout: 60_000 })

const TSC = join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc')
const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

/**
 * A project whose `orivon-sdk` is the smoke's stand-in, compiled as Next.js compiles: no `.ts` specifier allowed. Its page is the
 * Orivon functions page's first example in a component; `named` is how the project names the types, if it does.
 */
async function compiled (named: 'types' | 'reference' | 'nothing'): Promise<{ status: number | null, said: string }> {
  const root = mkdtempSync(join(tmpdir(), 'smoke-types-'))
  roots.push(root)
  const standIn = join(root, 'orivon-sdk')
  mkdirSync(standIn)
  writeFileSync(join(standIn, 'package.json'), JSON.stringify({ name: 'orivon-sdk', private: true, type: 'module', exports: GLOBALS_EXPORT }))
  expect(await standInGlobals(standIn)).toBeUndefined()
  const project = join(root, 'web3site')
  mkdirSync(join(project, 'node_modules'), { recursive: true })
  symlinkSync(standIn, join(project, 'node_modules', 'orivon-sdk'), 'dir')
  writeFileSync(join(project, 'page.tsx'), inComponent('next', await orivonExample() ?? ''))
  // The JSX of the component reads as any element: the types of React are no part of what is checked here.
  writeFileSync(join(project, 'jsx.d.ts'), 'declare namespace JSX { interface IntrinsicElements { [name: string]: unknown } }\n')
  if (named === 'reference') writeFileSync(join(project, 'orivon-env.d.ts'), readFileSync(join(REPO_ROOT, 'templates', 'web3site-next', 'orivon-env.d.ts'), 'utf8'))
  const options = { strict: true, noEmit: true, noUnusedLocals: true, noUnusedParameters: true, jsx: 'preserve', module: 'esnext', moduleResolution: 'bundler', target: 'ES2022', lib: ['dom', 'esnext'], skipLibCheck: true, ...(named === 'types' ? { types: ['orivon-sdk/globals'] } : { types: [] }) }
  writeFileSync(join(project, 'tsconfig.json'), JSON.stringify({ compilerOptions: options, include: ['**/*.ts', '**/*.tsx'], exclude: ['node_modules'] }))
  const ran = spawnSync(process.execPath, [TSC, '-p', '.'], { cwd: project, encoding: 'utf8' })
  return { status: ran.status, said: `${ran.stdout}${ran.stderr}`.trim() }
}

describe('the global orivon in a framework template, as the smoke checks it', () => {
  it('takes the first example of the Orivon functions page that calls orivon', async () => {
    const example = await orivonExample()
    expect(example).toContain("await orivon.fetch('docs.orivonstack.eth')")
    expect(example).not.toMatch(/^import /m)
  })

  it('puts the example in the page component of each framework, with nothing imported, its free names as parameters and what it declares returned', () => {
    const code = "const page = await orivon.fetch(`ipfs://${cid}/x`)\nconsole.log(page)\n"
    const react = inComponent('react', code)
    expect(react).toContain('export default function App() {')
    expect(react).toContain('  async function example(cid: string) {\n    const page = await orivon.fetch(`ipfs://${cid}/x`)\n    console.log(page)\n    return [page]\n  }')
    expect(react).toContain("return <button onClick={() => { void example('bafkqaaa') }}>Run</button>")
    expect(inComponent('next', code)).toMatch(/^'use client'\n\n\/\/ [^\n]*\nexport default function Page\(\) \{/)
    const vue = inComponent('vue', code)
    expect(vue).toContain('<script setup lang="ts">\nasync function example(cid: string) {')
    expect(vue).toContain(`<button @click="example('bafkqaaa')">Run</button>`)
    const svelte = inComponent('svelte', code)
    expect(svelte).toContain('<script lang="ts">\n  async function example(cid: string) {')
    expect(svelte).toContain(`<button onclick={() => example('bafkqaaa')}>Run</button>`)
    for (const text of [react, vue, svelte]) expect(text).not.toMatch(/^\s*import /m)
  })

  it('gives the stand-in orivon-sdk/globals as the published package has it, which types orivon where a project names it, under the settings of Next.js', async () => {
    const bare = await compiled('nothing')
    expect(bare.status).not.toBe(0)
    expect(bare.said).toContain("Cannot find name 'orivon'")
    expect(await compiled('types')).toEqual({ status: 0, said: '' })
    expect(await compiled('reference')).toEqual({ status: 0, said: '' })
  })
})
