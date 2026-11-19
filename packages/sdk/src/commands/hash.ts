// `orivon-sdk hash`: writes the manifest's `assets[]` and `.well-known/orivon-ddoc.json` from the files of the site
// folder, and prints the bundle hash the browser pins and the Unpacked card shows.
import type { CommandSpec, Parsed } from '../args.ts'
import { prepare, staleFindings, writeStale } from '../bundle/prepare.ts'
import type { Io } from '../main.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['check'] }

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const { findings, prepared } = await prepare(io.cwd, parsed.values['config'])
  if (prepared === undefined) {
    for (const finding of findings) io.out(words.findingLine(finding))
    return 1
  }
  const { declaration, stale } = prepared
  if (parsed.switches.has('check') && stale.length > 0) {
    for (const finding of staleFindings(prepared)) io.out(words.findingLine(finding))
    return 1
  }
  if (!parsed.switches.has('check')) for (const file of writeStale(prepared)) io.out(words.hashWrote(file))
  io.out(words.hashLine(declaration.bundleHash, declaration.leaves, declaration.manifest.length))
  return 0
}
