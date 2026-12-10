// What release.yml and sync.yml promise, read from their text (there is no YAML parser here, and none is wanted as a dependency).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'

const workflow = (name: string): Promise<string> => readFile(join(REPO_ROOT, '.github', 'workflows', name), 'utf8')

/** The `- run:` commands of a workflow, in order. */
const commands = (text: string): string[] => [...text.matchAll(/^ +- run: (.+)$/gm)].map((match) => (match[1] as string).trim())

const usesLines = (text: string): string[] => [...text.matchAll(/^ +(?:- )?uses: (.+)$/gm)].map((match) => (match[1] as string).trim())

/** The lines of every `run: |` block and every `- run:` line: the shell a workflow runs. */
function shell (text: string): string {
  const lines = text.split('\n')
  const found: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string
    const inline = /^ +(?:- )?run: (?!\|)(.+)$/.exec(line)
    if (inline !== null) found.push(inline[1] as string)
    if (/^ +(?:- )?run: \|$/.test(line)) {
      const indent = (/^( *)/.exec(lines[index + 1] ?? '')?.[1] ?? '').length
      for (let next = index + 1; next < lines.length && (lines[next] === '' || (/^( *)/.exec(lines[next] as string)?.[1] ?? '').length >= indent); next += 1) found.push(lines[next] as string)
    }
  }
  return found.join('\n')
}

describe.each(['release.yml', 'sync.yml'])('%s', (name) => {
  it('starts only by hand', async () => {
    const text = await workflow(name)
    expect(text).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:\n/m)
    expect(text).not.toMatch(/^ {2}(?:push|pull_request|pull_request_target|schedule|workflow_run):/m)
  })

  it('pins every action it uses to a full commit', async () => {
    const uses = usesLines(await workflow(name))
    expect(uses.length).toBeGreaterThan(0)
    for (const line of uses) expect(line, line).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}(?: #.*)?$/)
  })

  it('never splices an input into a script: an input reaches a command only through env', async () => {
    expect(shell(await workflow(name))).not.toMatch(/\$\{\{/)
  })
})

describe('release.yml', () => {
  it('takes a tag and a publish switch that is off by default', async () => {
    const text = await workflow('release.yml')
    expect(text).toMatch(/^ {6}tag:\n(?: {8}.*\n)*? {8}type: string\n(?: {8}.*\n)*? {8}required: true\n/m)
    expect(text).toMatch(/^ {6}publish:\n(?: {8}.*\n)*? {8}type: boolean\n(?: {8}.*\n)*? {8}default: false\n/m)
  })

  it('builds the tag it is given and checks that the tag names the version of the packages', async () => {
    const text = await workflow('release.yml')
    expect(text).toContain('ref: refs/tags/${{ inputs.tag }}')
    expect(text).toContain('TAG: ${{ inputs.tag }}')
    expect(shell(text)).toContain('test "$TAG" = "v$version"')
  })

  it('runs every check of ci.yml, in its order, before it builds anything', async () => {
    const release = commands(await workflow('release.yml'))
    const ci = commands(await readFile(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')).filter((command) => command.startsWith('npm run') || command === 'npm test')
    expect(ci.length).toBeGreaterThan(10)
    let from = 0
    for (const command of ci) {
      const at = release.indexOf(command, from)
      expect(at, `${command} is not in release.yml after the step before it`).toBeGreaterThanOrEqual(from)
      from = at + 1
    }
    expect(release.indexOf('npm ci')).toBeLessThan(release.indexOf('npm run typecheck'))
    expect(release.indexOf('npm run smoke')).toBeLessThan(release.indexOf('npm run build:packages'))
  })

  it('then runs the checks only a release owes, builds, shows what each package publishes and proves the tarballs as a consumer meets them', async () => {
    const text = await workflow('release.yml')
    const release = commands(text)
    const order = ['npm run check:published', 'npm run check:public-words -- --strict', 'npm run build:packages', 'npm run stage:packages', 'npm run verify:packed -- --install']
    const at = order.map((command) => release.indexOf(command))
    expect(at.every((index) => index >= 0), order.join(', ')).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(text).toContain('npm pack --dry-run "./out/release/$name"')
    expect(text).toMatch(/for name in contracts standards integration site sdk orivon-sdk; do\n\s+npm pack --dry-run/)
  })

  it('asks the public repository whether the synced commit is in its main, by ancestry', async () => {
    const run = shell(await workflow('release.yml'))
    expect(run).toContain('git ls-remote --exit-code "$repository" refs/heads/main')
    expect(run).toContain('merge-base --is-ancestor "$commit" FETCH_HEAD')
    expect(run).toContain('https://github.com/OrivonBrowser/orivon-mvp')
  })

  it('asks the public checkout it fetched whether every linked Orivon path exists at the synced commit, before it builds', async () => {
    const text = await workflow('release.yml')
    const against = 'npm run check:docs-links -- --against "$RUNNER_TEMP/public"'
    expect(text).toContain(against)
    expect(text).toContain('git init --quiet "$RUNNER_TEMP/public"')
    expect(text.indexOf('merge-base --is-ancestor')).toBeLessThan(text.indexOf(against))
    expect(commands(text).indexOf(against)).toBeLessThan(commands(text).indexOf('npm run build:packages'))
  })

  it('checks that each package carries its licence and notice files before anything is published', async () => {
    const text = await workflow('release.yml')
    expect(text.indexOf('npm run check:licence-files')).toBeGreaterThan(0)
    expect(text.indexOf('npm run check:licence-files')).toBeLessThan(text.indexOf('- name: Publish'))
  })

  it('publishes only when asked, dependencies first, with provenance and from the tarballs it verified', async () => {
    const text = await workflow('release.yml')
    const publish = text.slice(text.indexOf('- name: Publish'))
    expect(publish).toContain('if: ${{ inputs.publish }}')
    expect(publish).toContain('npm publish "./out/tarballs/$name-$version.tgz" --provenance --access public')
    expect(publish).toMatch(/for name in contracts standards integration site sdk orivon-sdk; do/)
    expect(publish).toContain('NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}')
    expect(text.match(/npm publish/g)).toHaveLength(1)
    expect(text).toMatch(/^ {6}id-token: write$/m)
    expect(text).toContain('the repository secret NPM_TOKEN is not set')
  })
})

describe('sync.yml', () => {
  it('takes the commits it syncs from, the first required', async () => {
    const text = await workflow('sync.yml')
    expect(text).toMatch(/^ {6}orivon_commit:\n(?: {8}.*\n)*? {8}type: string\n(?: {8}.*\n)*? {8}required: true\n/m)
    expect(text).toMatch(/^ {6}store_commit:\n(?: {8}.*\n)*? {8}type: string\n/m)
  })

  it('checks out the public Orivon repository at the commit with its whole history, and syncs from that checkout', async () => {
    const text = await workflow('sync.yml')
    expect(text).toMatch(/repository: OrivonBrowser\/orivon-mvp\n\s+ref: \$\{\{ inputs\.orivon_commit \}\}\n\s+path: orivon\n\s+fetch-depth: 0/)
    expect(shell(text)).toContain('npm run --silent sync -- "${args[@]}"')
    expect(shell(text)).toContain('--commit "$ORIVON_COMMIT"')
  })

  it('opens a pull request labelled sync, never pushes to the base branch and never forces', async () => {
    const run = shell(await workflow('sync.yml'))
    expect(run).toContain('gh pr create')
    expect(run).toContain('--label sync')
    expect(run).toContain('git push origin "HEAD:refs/heads/$branch"')
    expect(run).not.toMatch(/git push[^\n]*(?:--force|\s-f\b)/)
    expect(run).not.toMatch(/git push origin ("?)\$BASE/)
  })

  it('checks that the copies still agree with SOURCE.json before it opens anything', async () => {
    const run = commands(await workflow('sync.yml'))
    expect(run).toContain('npm run check:synced')
    const text = await workflow('sync.yml')
    expect(text.indexOf('npm run check:synced')).toBeLessThan(text.indexOf('gh pr create'))
  })

  it('asks for the two permissions it needs and no more', async () => {
    const text = await workflow('sync.yml')
    expect(text).toMatch(/^permissions:\n {2}contents: write\n {2}pull-requests: write\n/m)
    expect(text).not.toContain('id-token')
  })
})
