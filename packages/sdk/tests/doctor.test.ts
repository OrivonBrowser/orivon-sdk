import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { doctorChecks, findOnPath, run } from '../src/commands/doctor.ts'
import type { Check, DoctorInput } from '../src/commands/doctor.ts'
import * as words from '../src/words.ts'
import { FIXTURES, REAL, TABLE } from './support.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })
const folder = (): string => {
  const made = mkdtempSync(join(tmpdir(), 'orivon-sdk-doctor-test-'))
  folders.push(made)
  return made
}

/** A folder of programs that print what they are told, for a PATH that holds only them. */
function fakeBin (programs: Record<string, string>): string {
  const bin = folder()
  for (const [name, output] of Object.entries(programs)) {
    writeFileSync(join(bin, name), `#!/bin/sh\necho "${output}"\n`)
    chmodSync(join(bin, name), 0o755)
  }
  return bin
}

const rowOf = (checks: readonly Check[], what: string): Check | undefined => checks.find((check) => check.what === what)
const input = (env: NodeJS.ProcessEnv, extra: Partial<DoctorInput> = {}): DoctorInput => ({ cwd: folder(), env, entries: TABLE, ...extra })

// The fake programs are shell scripts, so these specs are for the systems that have /bin/sh.
describe.skipIf(process.platform === 'win32')('doctorChecks with a fake PATH', () => {
  it('reports git and Kubo with the version they print, and Orivon from the PATH', () => {
    const bin = fakeBin({ git: 'git version 9.9.9', ipfs: 'ipfs version 8.8.8', orivon: 'orivon' })
    const checks = doctorChecks(input({ PATH: bin }))
    expect(rowOf(checks, words.doctorGit)).toEqual({ level: 'ok', what: words.doctorGit, detail: 'git version 9.9.9' })
    expect(rowOf(checks, words.doctorKubo)).toEqual({ level: 'ok', what: words.doctorKubo, detail: 'ipfs version 8.8.8' })
    expect(rowOf(checks, words.doctorOrivon)).toEqual({ level: 'ok', what: words.doctorOrivon, detail: words.doctorOrivonAt('PATH', join(bin, 'orivon')) })
  })

  it('warns for what is not found: git, optional Kubo and Orivon', () => {
    const checks = doctorChecks(input({ PATH: folder() }))
    expect(rowOf(checks, words.doctorGit)).toEqual({ level: 'warn', what: words.doctorGit, detail: words.doctorGitMissing })
    expect(rowOf(checks, words.doctorKubo)).toEqual({ level: 'warn', what: words.doctorKubo, detail: words.doctorKuboMissing })
    expect(rowOf(checks, words.doctorOrivon)).toEqual({ level: 'warn', what: words.doctorOrivon, detail: words.doctorOrivonMissing })
    expect(words.doctorKuboMissing).toContain('optional, not found')
    expect(words.doctorOrivonMissing).toContain('not found: loading a folder needs it')
  })

  it('finds Orivon by ORIVON_APP first, then the PATH, then ORIVON_MVP_ROOT, and only where the path exists', () => {
    const app = join(folder(), 'orivon-app')
    writeFileSync(app, '')
    const bin = fakeBin({ orivon: 'orivon' })
    const root = folder()
    expect(rowOf(doctorChecks(input({ PATH: bin, ORIVON_APP: app, ORIVON_MVP_ROOT: root })), words.doctorOrivon)?.detail).toBe(words.doctorOrivonAt('ORIVON_APP', app))
    expect(rowOf(doctorChecks(input({ PATH: bin, ORIVON_APP: join(root, 'gone') })), words.doctorOrivon)?.detail).toBe(words.doctorOrivonAt('PATH', join(bin, 'orivon')))
    expect(rowOf(doctorChecks(input({ PATH: folder(), ORIVON_MVP_ROOT: root })), words.doctorOrivon)?.detail).toBe(words.doctorOrivonAt('ORIVON_MVP_ROOT', root))
    expect(rowOf(doctorChecks(input({ PATH: folder(), ORIVON_MVP_ROOT: join(root, 'gone') })), words.doctorOrivon)?.level).toBe('warn')
  })

  it('finds a program on a PATH of several folders, and not one that is not executable', () => {
    const bin = fakeBin({ tool: 'x' })
    const plain = folder()
    writeFileSync(join(plain, 'other'), 'x')
    expect(findOnPath('tool', { PATH: [plain, bin].join(delimiter) })).toBe(join(bin, 'tool'))
    expect(findOnPath('other', { PATH: plain })).toBeUndefined()
    expect(findOnPath('tool', {})).toBeUndefined()
  })
})

describe('doctorChecks', () => {
  it('has Node run a .ts file as it is and with the flag the SDK re-runs itself with', () => {
    const checks = doctorChecks(input({ PATH: folder() }))
    expect(rowOf(checks, words.doctorNode)).toEqual({ level: 'ok', what: words.doctorNode, detail: process.version })
    expect(rowOf(checks, words.doctorNodeTypes)).toEqual({ level: 'ok', what: words.doctorNodeTypes, detail: words.doctorNodeTypesOk })
    expect(rowOf(checks, words.doctorNodeFlag)).toEqual({ level: 'ok', what: words.doctorNodeFlag, detail: words.doctorNodeFlagOk })
  })

  it('names the synced commit with its release version, or as no release', () => {
    expect(rowOf(doctorChecks(input({ PATH: folder() })), words.doctorSynced)).toEqual({ level: 'ok', what: words.doctorSynced, detail: words.doctorSyncedAt(REAL.commit, REAL.orivonVersion) })
    expect(rowOf(doctorChecks(input({ PATH: folder() }, { entries: [] })), words.doctorSynced)?.level).toBe('fail')
  })

  it('skips the rows of a project folder where there is no orivon-sdk.json', () => {
    const checks = doctorChecks(input({ PATH: folder() }))
    expect(rowOf(checks, words.doctorProject)).toEqual({ level: 'ok', what: words.doctorProject, detail: words.doctorNoProject('orivon-sdk.json') })
    expect(rowOf(checks, words.doctorOut)).toBeUndefined()
  })

  it('checks that out/ can be written in a project folder, and fails for one that cannot', () => {
    const project = folder()
    writeFileSync(join(project, 'orivon-sdk.json'), '{ "sdk": 1 }')
    const checks = doctorChecks({ cwd: project, env: { PATH: '' }, entries: TABLE })
    expect(rowOf(checks, words.doctorProject)?.detail).toBe(project)
    expect(rowOf(checks, words.doctorOut)).toEqual({ level: 'ok', what: words.doctorOut, detail: words.doctorOutOk(join(project, 'out')) })
    mkdirSync(join(project, 'out'))
    if (process.platform !== 'win32' && process.getuid?.() !== 0) {
      chmodSync(join(project, 'out'), 0o500)
      expect(rowOf(doctorChecks({ cwd: project, env: { PATH: '' }, entries: TABLE }), words.doctorOut)?.level).toBe('fail')
      chmodSync(join(project, 'out'), 0o700)
    }
  })

  it('fails a project file that has problems, naming them', () => {
    const project = folder()
    writeFileSync(join(project, 'orivon-sdk.json'), '{ "sdk": 2 }')
    expect(rowOf(doctorChecks({ cwd: project, env: { PATH: '' }, entries: TABLE }), words.doctorProject)).toEqual({ level: 'fail', what: words.doctorProject, detail: words.configSdk(2) })
  })

  it('compares the vendored runtime with the SDK copy when the SDK has one, and says nothing when it has none', () => {
    const project = folder()
    writeFileSync(join(project, 'orivon-sdk.json'), '{ "sdk": 1 }')
    const copy = join(folder(), 'index.js')
    writeFileSync(copy, 'runtime')
    const at = (runtimeCopy: string): Check | undefined => rowOf(doctorChecks({ cwd: project, env: { PATH: '' }, entries: TABLE, runtimeCopy }), words.doctorRuntime)
    expect(at(join(project, 'no-copy.js'))).toBeUndefined()
    expect(at(copy)?.detail).toBe(words.doctorRuntimeMissing)
    mkdirSync(join(project, 'site/vendor'), { recursive: true })
    writeFileSync(join(project, 'site/vendor/orivon-integration.js'), 'runtime')
    expect(at(copy)).toEqual({ level: 'ok', what: words.doctorRuntime, detail: words.doctorRuntimeSame })
    writeFileSync(join(project, 'site/vendor/orivon-integration.js'), 'older runtime')
    expect(at(copy)).toEqual({ level: 'warn', what: words.doctorRuntime, detail: words.doctorRuntimeDiffers })
  })
})

describe('doctor run', () => {
  it('prints a row per check and a summary, and exits 1 only for a failure', async () => {
    const out: string[] = []
    const io = { cwd: FIXTURES, env: { PATH: '' } as NodeJS.ProcessEnv, out: (line: string) => out.push(line), err: () => undefined }
    const code = await run({ values: {}, switches: new Set(), positional: [] }, io)
    expect(code).toBe(0)
    expect(out[0]).toBe(words.checkLine({ level: 'ok', what: words.doctorNode, detail: process.version }))
    expect(out.at(-1)).toMatch(/^\d+ checks, \d+ warnings, 0 failures$/)
    expect(out.some((line) => line.startsWith('warn'))).toBe(true)
  })

  it('reads the project file --config names', async () => {
    const out: string[] = []
    const io = { cwd: tmpdir(), env: { PATH: '' } as NodeJS.ProcessEnv, out: (line: string) => out.push(line), err: () => undefined }
    expect(await run({ values: { config: join(FIXTURES, 'good/orivon-sdk.json') }, switches: new Set(), positional: [] }, io)).toBe(0)
    expect(out.some((line) => line.includes(words.doctorOut))).toBe(true)
  })
})
