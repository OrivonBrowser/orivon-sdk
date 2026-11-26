// `orivon-sdk hash`: writes the manifest's `assets[]` and the `hash` of each integration's module, and
// `.well-known/orivon-ddoc.json`, from the files of the site folder, and prints the bundle hash the browser pins and the
// Unpacked card shows.
import type { CommandSpec, Parsed } from '../args.ts'
import { refuseStale } from '../bundle/build-record.ts'
import { prepare, prepareAndWrite, staleFindings } from '../bundle/prepare.ts'
import type { WriteSeams } from '../bundle/prepare.ts'
import type { Io } from '../main.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['check'] }

export async function run (parsed: Parsed, io: Io, seams: WriteSeams = {}): Promise<number> {
  if (refuseStale(io, parsed.values['config'])) return 1
  const check = parsed.switches.has('check')
  const { findings, prepared, written } = check ? { ...await prepare(io.cwd, parsed.values['config']), written: [] } : await prepareAndWrite(io.cwd, parsed.values['config'], seams)
  if (prepared === undefined) {
    for (const finding of findings) io.out(words.findingLine(finding))
    return 1
  }
  const { declaration, stale } = prepared
  if (check && stale.length > 0) {
    for (const finding of staleFindings(prepared)) io.out(words.findingLine(finding))
    return 1
  }
  for (const file of written) io.out(words.hashWrote(file))
  io.out(words.hashLine(declaration.bundleHash, declaration.leaves, declaration.bytes))
  return 0
}
