// Building the program of a `linux` block with the display package's builder, for `build` and `start`.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { linuxTool } from './parts.ts'
import type { BuildOptions } from './parts.ts'
import { writeLinuxRecord } from './record.ts'

/** Whether the program is built here: `build` as written, else where the folder has a build system and no `program` is. */
export async function buildsProgram (project: Project): Promise<boolean> {
  const block = project.settings.linux
  if (block === undefined || block.build === false) return false
  if (block.build !== undefined) return true
  return block.program === undefined && (await linuxTool()).systemOf(project.dir) !== undefined
}

/** Builds it, and answers why it could not, in words. */
export async function buildLinux (project: Project, { say, env, platform = process.platform }: { say: (line: string) => void, env: NodeJS.ProcessEnv, platform?: NodeJS.Platform }): Promise<string | undefined> {
  if (platform === 'win32') return words.linuxOnWindows
  if (platform === 'darwin') say(words.linuxOnMac)
  const block = project.settings.linux
  const written = typeof block?.build === 'object' ? block.build : {}
  const options: BuildOptions = { env, say, ...written }
  try {
    const built = await (await linuxTool()).buildProgram(project.dir, options)
    const program = block?.program ?? built.program
    if (!existsSync(join(project.dir, program))) return words.linuxNoProgram(program)
    writeLinuxRecord(project.stateDir, { program, ...(built.files === undefined ? {} : { files: built.files }) })
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
