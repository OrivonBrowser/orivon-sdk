// The copy of the workflow that `release github-ipns` writes into a project: `.github/workflows/orivon.yml` of the template
// OrivonBrowser/orivon-publish, byte for byte, as a module the packages ship. `node scripts/publish-workflow.ts` writes it
// again from the template's tag `v1`, or with `--from <checkout of the template> [--ref <ref>]` from a copy on this computer.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'

export const COPY = 'packages/sdk/src/release/publish-workflow.ts'
export const SOURCE_PATH = '.github/workflows/orivon.yml'
export const TAG = 'v1'
const ADDRESS = `https://raw.githubusercontent.com/OrivonBrowser/orivon-publish/${TAG}/${SOURCE_PATH}`

export const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex')

/** The module that holds `text`, as this script writes it. */
export function render (text: string): string {
  const lines = text.split('\n').map((line) => `  ${JSON.stringify(line)}`).join(',\n')
  return `// Written by scripts/publish-workflow.ts from ${SOURCE_PATH} of OrivonBrowser/orivon-publish: never edited by hand
// (\`npm run check:publish-workflow\`). \`release github-ipns\` writes this text into a project as it is.
export const PUBLISH_WORKFLOW_SHA256 = '${hashOf(text)}'
export const PUBLISH_WORKFLOW = [
${lines}
].join('\\n')
`
}

/** The template's file: from the checkout `from` at `ref`, or from the tag on GitHub. */
export async function templateText (from: string | undefined, ref: string): Promise<string> {
  if (from === undefined) {
    const response = await fetch(ADDRESS, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error(`${ADDRESS} answered ${String(response.status)}`)
    return await response.text()
  }
  const shown = spawnSync('git', ['-C', from, 'show', `${ref}:${SOURCE_PATH}`], { encoding: 'utf8' })
  if (shown.status !== 0) throw new Error(`${ref}:${SOURCE_PATH} could not be read from ${from}: ${shown.stderr.trim()}`)
  return shown.stdout
}

export const optionOf = (argv: readonly string[], name: string): string | undefined => {
  const at = argv.indexOf(name)
  return at === -1 ? undefined : argv[at + 1]
}

if (isInvokedDirectly(import.meta.url)) {
  const argv = process.argv.slice(2)
  const text = await templateText(optionOf(argv, '--from'), optionOf(argv, '--ref') ?? TAG)
  const path = join(REPO_ROOT, COPY)
  const before = await readFile(path, 'utf8').catch(() => '')
  await writeFile(path, render(text))
  process.stdout.write(before === render(text) ? `${COPY}: as it was\n` : `${COPY}: written\n`)
}
