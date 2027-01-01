// The display of a project with a `linux` block, as one more plugin of it: its module is `site.js` of the display package,
// its options the block, with the program the last build left filled in.
import type { InstalledPlugin } from '../plugins/installed.ts'
import type { Project } from '../project.ts'
import { SDK_VERSION } from '../version.ts'
import { LINUX_NAME } from './names.ts'
import { linuxSite } from './parts.ts'
import { USUAL_PROGRAM, readLinuxRecord } from './record.ts'

export function linuxPlugin (project: Pick<Project, 'settings' | 'stateDir'>): InstalledPlugin | undefined {
  const block = project.settings.linux
  if (block === undefined) return undefined
  const { dir } = linuxSite()
  const built = readLinuxRecord(project.stateDir)
  const program = block.program ?? built.program ?? USUAL_PROGRAM
  // A folder the block names comes beside what the project's build installed, as it would on Linux.
  const files = block.files === undefined ? { files: built.files } : { files: block.files, installed: built.files }
  return {
    name: LINUX_NAME,
    version: SDK_VERSION,
    dir,
    module: './site.js',
    pages: undefined,
    runsProject: false,
    init: undefined,
    options: { ...block, program, ...Object.fromEntries(Object.entries(files).filter(([, folder]) => folder !== undefined)) }
  }
}
