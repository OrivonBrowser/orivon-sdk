// Where an adapter that builds a project itself writes what it built: `.orivon/raw`, which `build` stages the site from.
import { join } from 'node:path'
import type { Project } from '../project.ts'

export const RAW = 'raw'

export const rawDirOf = (project: Project): string => join(project.stateDir, RAW)
