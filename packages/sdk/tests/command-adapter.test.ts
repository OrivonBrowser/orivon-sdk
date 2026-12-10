// The command adapter through the two calls every adapter answers: a build command run and its output found, a dev server
// started by its command and found where it answers.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { commandAdapter } from '../src/adapters/command.ts'
import { AdapterFailure } from '../src/adapters/failure.ts'
import type { AdapterContext } from '../src/adapters/types.ts'
import { problem } from '../src/findings.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { folderOf } from './adapter-support.ts'
import { fakeProject, listens, unusedPort } from './dev-site-support.ts'

const WRITES = (folder: string): string => `node -e "require('fs').mkdirSync('${folder}',{recursive:true});require('fs').writeFileSync('${folder}/index.html','<!doctype html><title>built</title>')"`
const projectIn = (dir: string): Project => loadProject(dir).project as Project
const built = (settings: object): Project => projectIn(folderOf({ 'orivon.json': JSON.stringify(settings) }))

function contextOf (project: Project, mode: 'start' | 'build'): AdapterContext & { lines: string[] } {
  const lines: string[] = []
  return { project, mode, shim: '', log: (line) => { lines.push(line) }, lines }
}

describe('the command adapter', () => {
  it('runs the build command and gives the folder it wrote, where it is', async () => {
    const project = built({ build: { command: WRITES('out'), output: 'out' } })
    const ctx = contextOf(project, 'build')
    expect(await commandAdapter.build(ctx)).toEqual({ rawDir: join(project.dir, 'out') })
    expect(ctx.lines).toEqual([words.buildRunning(WRITES('out'))])
    expect(readFileSync(join(project.dir, 'out/index.html'), 'utf8')).toContain('built')
  })

  it('moves an output that is the out folder itself to .orivon/raw', async () => {
    const project = built({ build: { command: WRITES('dist'), output: 'dist' } })
    expect(await commandAdapter.build(contextOf(project, 'build'))).toEqual({ rawDir: join(project.stateDir, 'raw') })
    expect(existsSync(join(project.stateDir, 'raw/index.html'))).toBe(true)
    expect(existsSync(project.outDir)).toBe(false)
  })

  it('rejects with why the command did not succeed, and with what is missing when it wrote no folder', async () => {
    const failing = built({ build: { command: 'node -e "process.exit(3)"', output: 'out' } })
    const failed = await commandAdapter.build(contextOf(failing, 'build')).then(() => undefined, (error: unknown) => error)
    expect(failed).toBeInstanceOf(AdapterFailure)
    expect((failed as AdapterFailure).findings).toEqual([problem('orivon.json', words.buildCommandFailed('node -e "process.exit(3)"', 3))])
    const nothing = built({ build: { command: 'node -e ""', output: 'out' } })
    await expect(commandAdapter.build(contextOf(nothing, 'build'))).rejects.toMatchObject({ findings: [problem('out', words.buildNoOutput)] })
    await expect(commandAdapter.build(contextOf(built({ framework: 'react' }), 'build'))).rejects.toMatchObject({ findings: [problem('orivon.json', words.adaptersNoCommand('build'))] })
  })

  it('starts the dev server by its command and answers once it listens, and ends it when closed', async () => {
    const port = await unusedPort()
    const project = projectIn(fakeProject(port))
    const started = await commandAdapter.start(contextOf(project, 'start'))
    try {
      expect(started.upstream).toBe(`http://localhost:${String(port)}`)
      expect(await listens(port)).toBe(true)
    } finally {
      await started.close()
    }
    expect(await listens(port)).toBe(false)
  })

  it('rejects when the project names no command to start with, and when the command ends before it answers', async () => {
    await expect(commandAdapter.start(contextOf(built({ build: { command: 'node -e ""', output: 'out' } }), 'start'))).rejects.toMatchObject({ findings: [problem('orivon.json', words.devNoDevSection)] })
    const port = await unusedPort()
    const url = `http://localhost:${String(port)}`
    const ending = built({ build: { command: 'node -e ""', output: 'out' }, start: { command: 'node -e "process.exit(4)"', url } })
    await expect(commandAdapter.start(contextOf(ending, 'start'))).rejects.toMatchObject({ findings: [problem('orivon.json', words.devServerEndedFirst('node -e "process.exit(4)"', 4, url))] })
  })
})
