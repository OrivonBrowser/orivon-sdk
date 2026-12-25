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

/** The text of each job of a workflow, by its key. */
function jobsOf (text: string): Map<string, string> {
  const parts = text.slice(text.indexOf('\njobs:\n')).split(/^ {2}([\w-]+):$/m).slice(1)
  const found = new Map<string, string>()
  for (let index = 0; index < parts.length; index += 2) found.set(parts[index] as string, parts[index + 1] as string)
  return found
}

const TAG = '${{ github.event.release.tag_name || inputs.tag }}'

describe('how each starts', () => {
  it('sync.yml starts only by hand', async () => {
    const text = await workflow('sync.yml')
    expect(text).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:\n/m)
    expect(text).not.toMatch(/^ {2}(?:push|pull_request|pull_request_target|schedule|workflow_run|release):/m)
  })

  it('release.yml starts when a GitHub release is published, or by hand with a tag', async () => {
    const text = await workflow('release.yml')
    expect(text).toMatch(/^on:\n {2}release:\n {4}types: \[published\]\n {2}workflow_dispatch:\n {4}inputs:\n {6}tag:\n(?: {8}.*\n)*? {8}type: string\n {8}required: true\n\n/m)
    expect(text).not.toMatch(/^ {2}(?:push|pull_request|pull_request_target|schedule|workflow_run):/m)
  })
})

describe.each(['release.yml', 'sync.yml'])('%s', (name) => {
  it('pins every action it uses to a full commit', async () => {
    const uses = usesLines(await workflow(name)).filter((line) => !line.startsWith('./'))
    expect(uses.length).toBeGreaterThan(0)
    for (const line of uses) expect(line, line).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}(?: #.*)?$/)
  })

  it('never splices an input into a script: an input reaches a command only through env', async () => {
    expect(shell(await workflow(name))).not.toMatch(/\$\{\{/)
  })
})

describe('release.yml', () => {
  it('builds the tag it is given, in every job that checks the repository out', async () => {
    const text = await workflow('release.yml')
    expect(text).toContain(`TAG: ${TAG}`)
    for (const [name, job] of jobsOf(text)) if (job.includes('actions/checkout@')) expect(job, name).toContain(`ref: refs/tags/${TAG}`)
    expect(jobsOf(text).get('ci')).toContain(`ref: refs/tags/${TAG}`)
  })

  it('goes on only for a tag that names the version of the packages, on a commit of main', async () => {
    const jobs = jobsOf(await workflow('release.yml'))
    const tag = shell(jobs.get('tag') ?? '')
    expect(tag).toContain('test "$TAG" = "v$version"')
    expect(tag).toContain('git merge-base --is-ancestor HEAD refs/remotes/origin/main')
    expect(jobs.get('tag')).toContain('fetch-depth: 0')
    expect(jobs.get('ci')).toMatch(/^ {4}needs: tag$/m)
    expect(jobs.get('packages')).toMatch(/^ {4}needs: tag$/m)
  })

  it('runs ci.yml itself, on the three systems', async () => {
    const ci = jobsOf(await workflow('release.yml')).get('ci') ?? ''
    expect(ci).toContain('uses: ./.github/workflows/ci.yml')
    expect(ci).toMatch(/^ {6}all_systems: true$/m)
  })

  it('runs the checks only a release owes, builds, shows what each package publishes and proves the tarballs as a consumer meets them', async () => {
    const packages = jobsOf(await workflow('release.yml')).get('packages') ?? ''
    const release = commands(packages)
    const order = ['npm ci', 'npm run check:published', 'npm run build:packages', 'npm run stage:packages', 'npm run verify:packed -- --install']
    const at = order.map((command) => release.indexOf(command))
    expect(at.every((index) => index >= 0), order.join(', ')).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(packages).toContain('npm pack --dry-run "./out/release/$name"')
    expect(packages).toMatch(/for name in contracts standards integration site sdk orivon-sdk; do\n\s+npm pack --dry-run/)
    expect(packages.indexOf('npm run verify:packed')).toBeLessThan(packages.indexOf('actions/upload-artifact@'))
  })

  it('asks the public repository for the synced commit and every linked path, by ancestry and before it builds, whenever the record says the commit is public', async () => {
    const packages = jobsOf(await workflow('release.yml')).get('packages') ?? ''
    const run = shell(packages)
    expect(run).toContain("published=$(node -p \"require('./SOURCE.json').published === true\")")
    expect(run).toContain('git ls-remote --exit-code "$repository" refs/heads/main')
    expect(run).toContain('merge-base --is-ancestor "$commit" FETCH_HEAD')
    expect(run).toContain('https://github.com/OrivonBrowser/orivon-mvp')
    const against = 'npm run check:docs-links -- --against "$RUNNER_TEMP/public"'
    expect(run).toContain(against)
    expect(run).toContain('git init --quiet "$RUNNER_TEMP/public"')
    expect(packages.indexOf('merge-base --is-ancestor')).toBeLessThan(packages.indexOf(against))
    expect(packages.indexOf(against)).toBeLessThan(packages.indexOf('npm run build:packages'))
    expect(packages.match(/if: .*/g)).toEqual(["if: ${{ steps.source.outputs.published == 'true' }}", "if: ${{ steps.source.outputs.published == 'true' }}"])
  })

  it('publishes only for a GitHub release, after every other job, dependencies first, with provenance and from the tarballs it verified', async () => {
    const text = await workflow('release.yml')
    const publish = jobsOf(text).get('publish') ?? ''
    expect(publish).toMatch(/^ {4}if: \$\{\{ github\.event_name == 'release' \}\}$/m)
    expect(publish).toMatch(/^ {4}needs: \[tag, ci, packages\]$/m)
    expect(publish).toMatch(/for name in contracts standards integration site sdk orivon-sdk; do/)
    expect(publish).toContain('tarball="./tarballs/$name-$version.tgz"')
    expect(publish).toContain('npm publish "$tarball" --provenance --access public --tag "$dist_tag"')
    expect(shell(text).match(/npm publish/g)).toHaveLength(1)
  })

  it('holds no npm token, and gives the right to ask for one to the publish job alone, which runs none of this repository', async () => {
    const text = await workflow('release.yml')
    expect(text).not.toMatch(/secrets\.|NPM_TOKEN|NODE_AUTH_TOKEN/)
    for (const [name, job] of jobsOf(text)) expect(job.includes('id-token: write'), name).toBe(name === 'publish')
    const publish = jobsOf(text).get('publish') ?? ''
    expect(publish).not.toContain('actions/checkout@')
    expect(shell(publish)).not.toMatch(/npm (?:ci|install|run|test)\b/)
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
