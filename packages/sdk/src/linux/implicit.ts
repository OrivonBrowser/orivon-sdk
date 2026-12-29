// A folder with no orivon.json that is a Linux program is read as if it held `"linux": {}`, as a framework's project is read
// by what its folder shows: `start` and `build` work before `init` has run.
import { listProject } from '../project-files.ts'
import type { Fields } from '../findings.ts'
import { detectLinux } from './detect.ts'
import type { LinuxSettings } from './settings.ts'

export function implicitLinux (dir: string, packageJson: Fields | null): LinuxSettings | undefined {
  try {
    const found = detectLinux(dir, listProject(dir), packageJson ?? {})
    return found?.kind === 'build' ? {} : found?.kind === 'program' ? { program: found.program } : undefined
  } catch {
    // A folder that cannot be listed or a builder that is not installed says nothing of the project: the usual refusal follows.
    return undefined
  }
}
