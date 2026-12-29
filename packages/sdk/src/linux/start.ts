// The program of a `linux` block under `start`: built before anything is served, then again on each save of its sources.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { problem } from '../findings.ts'
import type { Io } from '../main.ts'
import { loadProject } from '../project.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { buildLinux, buildsProgram } from './program.ts'
import { readLinuxRecord } from './record.ts'
import { sourcesOf, watchSources } from './watch.ts'

export interface ProgramStart { close (): void }

/**
 * Builds the program and watches its sources; `undefined` where there is nothing to build. A first build that fails ends
 * `start` unless an earlier one left a program, whose site is then served.
 */
export async function startProgram (project: Project, shown: string, io: Io): Promise<{ failed: true } | { failed: false, started?: ProgramStart }> {
  if (!await buildsProgram(project)) return { failed: false }
  const say = (line: string): void => { io.out(line) }
  const given = sourcesOf(project.dir)
  const why = await buildLinux(project, { env: io.env, say })
  if (why !== undefined) {
    io.out(words.findingLine(problem(shown, why)))
    const earlier = readLinuxRecord(project.stateDir).program
    if (earlier === undefined || !existsSync(join(project.dir, earlier))) return { failed: true }
    io.out(words.linuxKeptProgram)
  }
  const watch = watchSources(project.dir, given, async () => {
    const now = loadProject(project.dir).project ?? project
    const failed = await buildLinux(now, { env: io.env, say })
    if (failed === undefined) say(words.linuxRebuilt)
    else {
      say(words.findingLine(problem(shown, failed)))
      say(words.linuxKeptProgram)
    }
  }, (reason) => { say(words.linuxSourceWatchFailed(reason)) })
  return { failed: false, started: watch }
}
