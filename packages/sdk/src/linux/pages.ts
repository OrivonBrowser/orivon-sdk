// The display's own page, for a Linux program with no page of its own. It is built on first use, so it is made while the
// plugins are asked, and read from here after.
import { linuxSite } from './parts.ts'
import type { Project } from '../project.ts'

const made = new Map<string, string>()

/** Makes the page folder, for `linuxPages`. */
export async function makeLinuxPages (project: Project): Promise<void> {
  made.set(project.dir, await linuxSite().pagesDir())
}

/** The folder made for `project`, or the display's own folder while none is: what makes a site of it only asks that there is one. */
export const linuxPages = (project: Project): string => made.get(project.dir) ?? linuxSite().dir
