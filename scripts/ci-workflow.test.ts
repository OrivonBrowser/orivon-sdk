// What ci.yml promises, read from its text (there is no YAML parser here, and none is wanted as a dependency).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'

async function jobs (): Promise<{ text: string, jobs: Map<string, string> }> {
  const text = await readFile(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  const body = text.slice(text.indexOf('\njobs:\n'))
  const parts = body.split(/^  ([\w-]+):$/m).slice(1)
  const found = new Map<string, string>()
  for (let index = 0; index < parts.length; index += 2) found.set(parts[index] as string, parts[index + 1] as string)
  return { text, jobs: found }
}

describe('ci.yml', () => {
  it('lets a person start it by hand with an all_systems switch that is off by default', async () => {
    const { text } = await jobs()
    expect(text).toMatch(/^ {2}workflow_dispatch:\n {4}inputs:\n {6}all_systems:\n(?: {8}.*\n)*? {8}type: boolean\n(?: {8}.*\n)*? {8}default: false\n/m)
  })

  it('can be called by a release, and checks out only the commit the run is on', async () => {
    const { text, jobs: found } = await jobs()
    expect(text).toMatch(/^ {2}workflow_call:\n\n/m)
    for (const [name, job] of found) expect(job, name).not.toMatch(/^ +ref:/m)
  })

  it('runs the typecheck and the tests on Node 22.18 and 24, on ubuntu, and on Windows and macOS only for all_systems', async () => {
    const test = (await jobs()).jobs.get('test') ?? ''
    expect(test).toMatch(/node: \['22\.18', '24'\]/)
    expect(test).toContain('node-version: ${{ matrix.node }}')
    expect(test).toContain('runs-on: ${{ matrix.os }}')
    const expression = /os: \$\{\{ fromJSON\(inputs\.all_systems && '(\[[^']*\])' \|\| '(\[[^']*\])'\) \}\}/.exec(test)
    expect(expression).not.toBeNull()
    expect(JSON.parse(expression?.[2] ?? '[]')).toEqual(['ubuntu-latest'])
    expect(JSON.parse(expression?.[1] ?? '[]')).toEqual(['ubuntu-latest', 'windows-latest', 'macos-latest'])
    expect(test).toContain('- run: npm run typecheck')
    expect(test).toContain('- run: npm test')
    expect(test).not.toContain('npm run check')
  })

  it('runs the spec that npm test leaves out for its compiler, on the system whose keyboard data a site ships', async () => {
    const compiled = (await jobs()).jobs.get('compiled') ?? ''
    expect(compiled).toContain('runs-on: ubuntu-24.04')
    expect(compiled).toContain('libxkbcommon-dev')
    expect(compiled).toContain('- run: npm run test:linux -- tests/page/keymap.test.ts')
  })

  it('runs the guards once, on one system', async () => {
    const check = (await jobs()).jobs.get('check') ?? ''
    expect(check).not.toContain('strategy:')
    expect(check).toContain('runs-on: ubuntu-latest')
    expect(check).toContain("node-version: '24'")
    expect(check).not.toContain('- run: npm test')
    expect(check).not.toContain('npm run typecheck')
  })

  it('takes every template through the developer path in the guards job, after the guards', async () => {
    const check = (await jobs()).jobs.get('check') ?? ''
    expect(check).toContain('- run: npm run smoke')
    expect(check.indexOf('- run: npm run smoke')).toBeGreaterThan(check.indexOf('- run: npm run check:ambient'))
  })
})
