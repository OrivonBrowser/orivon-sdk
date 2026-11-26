import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { doctorChecks, findOnPath, run } from '../src/commands/doctor.ts'
import { labelOf } from '../src/compat.ts'
import type { CompatEntry } from '../src/compat.ts'
import type { Check, DoctorInput, VendoredRuntime } from '../src/commands/doctor.ts'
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

/** The package.json an installed app keeps beside its program, with the version it names. */
function appVersion (beside: string, version: string): void {
  mkdirSync(join(beside, 'resources', 'app'), { recursive: true })
  writeFileSync(join(beside, 'resources', 'app', 'package.json'), JSON.stringify({ name: 'orivon', version }))
}

/** A source checkout with the package.json it has, and `src/main/unpacked/` when it holds Unpacked integrations. */
function sourceRoot (version: string | undefined, unpacked: boolean): string {
  const root = folder()
  if (version !== undefined) writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'orivon', version }))
  if (unpacked) mkdirSync(join(root, 'src', 'main', 'unpacked'), { recursive: true })
  return root
}

/** The newest synced entry: a release `orivonVersion` names, or no release when it is null. */
const synced = (orivonVersion: string | null, developerMode: boolean): CompatEntry => ({ ...REAL, orivonVersion, developerMode })

const rowOf = (checks: readonly Check[], what: string): Check | undefined => checks.find((check) => check.what === what)
const input = (env: NodeJS.ProcessEnv, extra: Partial<DoctorInput> = {}): DoctorInput => ({ cwd: folder(), env, entries: TABLE, ...extra })

// The fake programs are shell scripts, so these specs are for the systems that have /bin/sh.
describe.skipIf(process.platform === 'win32')('doctorChecks with a fake PATH', () => {
  it('reports git and Kubo with the version they print, and Orivon from the PATH', () => {
    const bin = fakeBin({ git: 'git version 9.9.9', ipfs: 'ipfs version 8.8.8', orivon: 'orivon' })
    appVersion(bin, '0.1.0')
    const checks = doctorChecks(input({ PATH: bin }))
    expect(rowOf(checks, words.doctorGit)).toEqual({ level: 'ok', what: words.doctorGit, detail: 'git version 9.9.9' })
    expect(rowOf(checks, words.doctorKubo)).toEqual({ level: 'ok', what: words.doctorKubo, detail: 'ipfs version 8.8.8' })
    expect(rowOf(checks, words.doctorOrivon)).toMatchObject({ level: 'ok', what: words.doctorOrivon })
    expect(rowOf(checks, words.doctorOrivon)?.detail.startsWith(words.doctorOrivonAt('PATH', join(bin, 'orivon')))).toBe(true)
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
    expect(rowOf(doctorChecks(input({ PATH: bin, ORIVON_APP: app, ORIVON_MVP_ROOT: root })), words.doctorOrivon)?.detail).toContain(words.doctorOrivonAt('ORIVON_APP', app))
    expect(rowOf(doctorChecks(input({ PATH: bin, ORIVON_APP: join(root, 'gone') })), words.doctorOrivon)?.detail).toContain(words.doctorOrivonAt('PATH', join(bin, 'orivon')))
    expect(rowOf(doctorChecks(input({ PATH: folder(), ORIVON_MVP_ROOT: root })), words.doctorOrivon)?.detail).toContain(words.doctorOrivonAt('ORIVON_MVP_ROOT', root))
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
  it('has Node run a .ts file as it is, with no flag', () => {
    const checks = doctorChecks(input({ PATH: folder() }))
    expect(rowOf(checks, words.doctorNode)).toEqual({ level: 'ok', what: words.doctorNode, detail: process.version })
    expect(rowOf(checks, words.doctorNodeTypes)).toEqual({ level: 'ok', what: words.doctorNodeTypes, detail: words.doctorNodeTypesOk })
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

  it('compares each vendored runtime with the SDK copy of it, and has no row for one the project does not vendor or the SDK has no copy of', () => {
    const project = folder()
    writeFileSync(join(project, 'orivon-sdk.json'), '{ "sdk": 1 }')
    const copy = join(folder(), 'index.js')
    writeFileSync(copy, 'runtime')
    const other = join(folder(), 'site.js')
    writeFileSync(other, 'site runtime')
    const rows = (runtimes: readonly VendoredRuntime[]): Check[] => doctorChecks({ cwd: project, env: { PATH: '' }, entries: TABLE, runtimes }).filter((check) => check.what === words.doctorRuntime)
    const integration = { file: 'vendor/orivon-integration.js', copy }
    const site = { file: 'vendor/orivon-site.js', copy: other }
    expect(rows([integration, site])).toEqual([])
    expect(rows([{ ...integration, copy: join(project, 'no-copy.js') }])).toEqual([])
    mkdirSync(join(project, 'site/vendor'), { recursive: true })
    writeFileSync(join(project, 'site/vendor/orivon-integration.js'), 'runtime')
    expect(rows([integration, site])).toEqual([{ level: 'ok', what: words.doctorRuntime, detail: words.doctorRuntimeSame('site/vendor/orivon-integration.js') }])
    writeFileSync(join(project, 'site/vendor/orivon-integration.js'), 'older runtime')
    writeFileSync(join(project, 'site/vendor/orivon-site.js'), 'site runtime')
    expect(rows([integration, site])).toEqual([
      { level: 'warn', what: words.doctorRuntime, detail: words.doctorRuntimeDiffers('site/vendor/orivon-integration.js') },
      { level: 'ok', what: words.doctorRuntime, detail: words.doctorRuntimeSame('site/vendor/orivon-site.js') }
    ])
  })

  it('names the folder the project says, and out/site with a build, where a runtime is vendored', () => {
    const copy = join(folder(), 'index.js')
    writeFileSync(copy, 'runtime')
    const runtimes = [{ file: 'vendor/orivon-integration.js', copy }]
    const project = folder()
    writeFileSync(join(project, 'orivon-sdk.json'), '{ "sdk": 1, "site": "web" }')
    mkdirSync(join(project, 'web/vendor'), { recursive: true })
    writeFileSync(join(project, 'web/vendor/orivon-integration.js'), 'runtime')
    const detail = (root: string): string | undefined => doctorChecks({ cwd: root, env: { PATH: '' }, entries: TABLE, runtimes }).find((check) => check.what === words.doctorRuntime)?.detail
    expect(detail(project)).toBe(words.doctorRuntimeSame('web/vendor/orivon-integration.js'))
    const built = folder()
    writeFileSync(join(built, 'orivon-sdk.json'), '{ "sdk": 1, "build": { "command": "npm run build", "output": "dist" } }')
    mkdirSync(join(built, 'out/site/vendor'), { recursive: true })
    writeFileSync(join(built, 'out/site/vendor/orivon-integration.js'), 'runtime')
    expect(detail(built)).toBe(words.doctorRuntimeSame('out/site/vendor/orivon-integration.js'))
  })
})

describe('the Orivon row against the Orivon the SDK is synced to', () => {
  const rowFor = (env: NodeJS.ProcessEnv, entry: CompatEntry): Check => rowOf(doctorChecks(input({ PATH: folder(), ...env }, { entries: [entry] })), words.doctorOrivon) as Check

  it('reads a source checkout\'s version and says ok when it is the synced release or newer', () => {
    const synced020 = synced('0.2.0', true)
    const same = rowFor({ ORIVON_MVP_ROOT: sourceRoot('0.2.0', true) }, synced020)
    expect(same.level).toBe('ok')
    expect(same.detail).toBe(words.doctorOrivonVersion(words.doctorOrivonAt('ORIVON_MVP_ROOT', same.detail.split(' (from')[0] as string), '0.2.0'))
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('0.10.0', true) }, synced020).level).toBe('ok')
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('1.0.0', false) }, synced020).level).toBe('ok')
  })

  it('warns, naming both, when the checkout is older than the synced release, a pre-release of it included', () => {
    const root = sourceRoot('0.1.9', true)
    const older = rowFor({ ORIVON_MVP_ROOT: root }, synced('0.2.0', true))
    expect(older).toEqual({ level: 'warn', what: words.doctorOrivon, detail: words.doctorOrivonOlder(words.doctorOrivonAt('ORIVON_MVP_ROOT', root), '0.1.9', 'Orivon 0.2.0') })
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('0.2.0-beta.1', true) }, synced('0.2.0', true)).level).toBe('warn')
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('0.2.0', true) }, synced('0.2.0', true)).level).toBe('ok')
  })

  it('warns when the version cannot be read, or is no version, and says where it looked', () => {
    const none = sourceRoot(undefined, true)
    expect(rowFor({ ORIVON_MVP_ROOT: none }, synced('0.2.0', true))).toEqual({
      level: 'warn', what: words.doctorOrivon, detail: words.doctorOrivonUnreadable(words.doctorOrivonAt('ORIVON_MVP_ROOT', none), 'package.json', 'Orivon 0.2.0')
    })
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('next', true) }, synced('0.2.0', true)).detail).toContain('cannot be ordered against Orivon 0.2.0')
  })

  it('compares nothing with a synced commit that is no release, except that a checkout with no src/main/unpacked/ lacks what the commit has', () => {
    const commit = synced(null, true)
    const without = sourceRoot('0.2.0', false)
    expect(rowFor({ ORIVON_MVP_ROOT: without }, commit)).toEqual({
      level: 'warn', what: words.doctorOrivon, detail: words.doctorOrivonNoUnpackedFolder(words.doctorOrivonAt('ORIVON_MVP_ROOT', without), '0.2.0', labelOf(commit))
    })
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('0.2.0', true) }, commit).level).toBe('ok')
    expect(rowFor({ ORIVON_MVP_ROOT: without }, synced(null, false)).level).toBe('ok')
    expect(rowFor({ ORIVON_MVP_ROOT: without }, commit).detail).not.toContain('is no release, so the two are not compared')
    expect(rowFor({ ORIVON_MVP_ROOT: sourceRoot('0.2.0', true) }, commit).detail).toContain('is no release, so the two are not compared')
  })

  it('reads resources/app/package.json beside the program of an installed app, and says the version is not readable there when it is not', () => {
    const where = folder()
    const app = join(where, 'orivon')
    writeFileSync(app, '')
    expect(rowFor({ ORIVON_APP: app }, synced('0.2.0', true))).toEqual({
      level: 'warn', what: words.doctorOrivon, detail: words.doctorOrivonUnreadable(words.doctorOrivonAt('ORIVON_APP', app), 'resources/app/package.json', 'Orivon 0.2.0')
    })
    appVersion(where, '0.2.0')
    expect(rowFor({ ORIVON_APP: app }, synced('0.2.0', true))).toEqual({ level: 'ok', what: words.doctorOrivon, detail: words.doctorOrivonVersion(words.doctorOrivonAt('ORIVON_APP', app), '0.2.0') })
    appVersion(where, '0.1.0')
    expect(rowFor({ ORIVON_APP: app }, synced('0.2.0', true)).level).toBe('warn')
  })

  it.skipIf(process.platform === 'win32')('looks beside the program a link on the PATH points to, not beside the link', () => {
    const home = folder()
    writeFileSync(join(home, 'orivon'), '#!/bin/sh\n')
    chmodSync(join(home, 'orivon'), 0o755)
    appVersion(home, '0.2.0')
    const bin = folder()
    symlinkSync(join(home, 'orivon'), join(bin, 'orivon'))
    const row = rowOf(doctorChecks(input({ PATH: bin }, { entries: [synced('0.2.0', true)] })), words.doctorOrivon)
    expect(row).toEqual({ level: 'ok', what: words.doctorOrivon, detail: words.doctorOrivonVersion(words.doctorOrivonAt('PATH', join(bin, 'orivon')), '0.2.0') })
  })

  it('has no row for a version to compare when no Orivon is found, which stays the one warning it was', () => {
    expect(rowFor({}, synced('0.2.0', true))).toEqual({ level: 'warn', what: words.doctorOrivon, detail: words.doctorOrivonMissing })
  })
})

describe('the Unpacked integrations row', () => {
  const rowAt = (entries: readonly CompatEntry[]): Check | undefined => rowOf(doctorChecks(input({ PATH: folder() }, { entries })), words.doctorUnpacked)

  it('warns, saying dev prints the from-source steps, when the synced Orivon has no Unpacked integrations or does not say', () => {
    const silent = { ...REAL } as Partial<CompatEntry>
    delete silent.developerMode
    for (const entry of [synced('0.2.0', false), silent as CompatEntry]) {
      expect(rowAt([entry])).toEqual({ level: 'warn', what: words.doctorUnpacked, detail: 'the synced Orivon has no Unpacked integrations: dev prints the from-source steps' })
    }
  })

  it('says ok, with the steps that turn the setting on, when the synced Orivon loads a folder', () => {
    expect(rowAt([synced(null, true)])).toEqual({
      level: 'ok', what: words.doctorUnpacked, detail: 'the synced Orivon loads a folder: turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder...'
    })
  })

  it('reads the newest entry, and has no row when the table holds none', () => {
    expect(rowAt([synced('0.1.0', true), synced(null, false)])?.level).toBe('warn')
    expect(rowAt([])).toBeUndefined()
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

  it('reads the project folder --config names, and says a folder with no project file holds none', async () => {
    const out: string[] = []
    const io = { cwd: FIXTURES, env: { PATH: '' } as NodeJS.ProcessEnv, out: (line: string) => out.push(line), err: () => undefined }
    expect(await run({ values: { config: 'good' }, switches: new Set(), positional: [] }, io)).toBe(0)
    expect(out.some((line) => line.includes(words.doctorOut))).toBe(true)
    const bare: string[] = []
    expect(await run({ values: { config: 'good/site' }, switches: new Set(), positional: [] }, { ...io, out: (line: string) => bare.push(line) })).toBe(0)
    expect(bare).toContain(words.checkLine({ level: 'ok', what: words.doctorProject, detail: words.doctorNoProject(join('good/site', 'orivon-sdk.json')) }))
  })

  it('reads the project file --config names', async () => {
    const out: string[] = []
    const io = { cwd: tmpdir(), env: { PATH: '' } as NodeJS.ProcessEnv, out: (line: string) => out.push(line), err: () => undefined }
    expect(await run({ values: { config: join(FIXTURES, 'good/orivon-sdk.json') }, switches: new Set(), positional: [] }, io)).toBe(0)
    expect(out.some((line) => line.includes(words.doctorOut))).toBe(true)
  })
})
