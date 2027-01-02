// The workflow `release github-ipns` writes is the copy `scripts/publish-workflow.ts` made: its module holds the text, the
// text's hash and nothing else. It is also held to the template's tag `v1`, on GitHub or with `--against <checkout of
// orivon-publish> [--ref <ref>]` on this computer; where neither can be read, it says that it compared nothing.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'
import { COPY, TAG, hashOf, optionOf, render, templateText } from './publish-workflow.ts'

const RUN = 'write it again with `node scripts/publish-workflow.ts`'

/** The text the module at `source` holds and the hash it records, or undefined when it is not the shape the script writes. */
function read (source: string): { text: string, hash: string } | undefined {
  const hash = /^export const PUBLISH_WORKFLOW_SHA256 = '([0-9a-f]{64})'$/m.exec(source)?.[1]
  const body = /^export const PUBLISH_WORKFLOW = \[\n([\s\S]*)\n\]\.join\('\\n'\)$/m.exec(source)?.[1]
  if (hash === undefined || body === undefined) return undefined
  try {
    const lines: unknown = JSON.parse(`[${body}]`)
    return Array.isArray(lines) && lines.every((line) => typeof line === 'string') ? { text: lines.join('\n'), hash } : undefined
  } catch {
    return undefined
  }
}

export interface Checked {
  problems: Problem[]
  /** Why the copy was not held to the template; undefined when it was. */
  uncompared?: string
}

export async function checkPublishWorkflow (root: string, template: () => Promise<string>): Promise<Checked> {
  const source = await readFile(join(root, COPY), 'utf8').catch(() => undefined)
  if (source === undefined) return { problems: [{ file: COPY, what: `is missing: ${RUN}` }] }
  const copy = read(source)
  if (copy === undefined || hashOf(copy.text) !== copy.hash || render(copy.text) !== source) return { problems: [{ file: COPY, what: `was edited by hand: ${RUN}` }] }
  let wanted: string
  try {
    wanted = await template()
  } catch (error) {
    return { problems: [], uncompared: (error as Error).message }
  }
  return { problems: wanted === copy.text ? [] : [{ file: COPY, what: `differs from the template: ${RUN}` }] }
}

if (isInvokedDirectly(import.meta.url)) {
  const argv = process.argv.slice(2)
  // The repository root is the first argument, when there is one that is no option.
  const root = argv[0] === undefined || argv[0].startsWith('--') ? rootFromArgv([]) : rootFromArgv()
  const { problems, uncompared } = await checkPublishWorkflow(root, async () => await templateText(optionOf(argv, '--against'), optionOf(argv, '--ref') ?? TAG))
  if (uncompared !== undefined) process.stdout.write(`check:publish-workflow: compared nothing with the template: ${uncompared}\n`)
  report('check:publish-workflow', problems)
}
