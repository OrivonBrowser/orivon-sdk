// What `doctor` says about this computer and this project folder.
import { counted, shown } from './shared.ts'
import { LOAD_FOLDER } from './folder.ts'

export const checkLine = (check: { level: string, what: string, detail: string }): string => `${check.level.padEnd(4)} ${check.what}: ${check.detail}`
export const doctorNode = 'Node'
export const doctorNodeOld = (version: string, wanted: string): string => `${version} is older than ${wanted}, which runs the SDK from source`
export const doctorNodeTypes = 'Node runs a .ts file'
export const doctorNodeTypesOk = 'type stripping works'
export const doctorNodeTypesFail = (reason: string): string => `Node 22.18 or newer runs TypeScript directly; this Node did not (${reason})`
export const doctorGit = 'git'
export const doctorGitMissing = 'not found: init, listing and the reproduce line of a listing use it'
export const doctorKubo = 'Kubo'
export const doctorKuboMissing = 'optional, not found: pack --kubo cross-checks a CID with it'
export const doctorOrivon = 'Orivon'
export const doctorOrivonMissing = 'not found: loading a folder needs it (set ORIVON_APP, put orivon on PATH, or set ORIVON_MVP_ROOT)'
export const doctorOrivonAt = (source: string, path: string): string => `${path} (from ${source})`
const SYNCED_TO = 'which this SDK is synced to'
export const doctorOrivonVersion = (at: string, version: string): string => `${at}: version ${version}`
export const doctorOrivonUnreadable = (at: string, looked: string, synced: string): string => `${at}: its version is not readable there (no ${looked}), so it cannot be compared with ${synced}, ${SYNCED_TO}`
export const doctorOrivonOlder = (at: string, version: string, synced: string): string => `${at}: version ${version} is older than ${synced}, ${SYNCED_TO}`
export const doctorOrivonNoOrder = (at: string, version: string, synced: string): string => `${at}: version ${shown(version)} cannot be ordered against ${synced}, ${SYNCED_TO}`
export const doctorOrivonNotCompared = (at: string, version: string, synced: string): string => `${at}: version ${version}; ${synced}, ${SYNCED_TO}, is no release, so the two are not compared`
export const doctorOrivonNoUnpackedFolder = (at: string, version: string, synced: string): string => `${at}: version ${version} has no src/main/unpacked/, which ${synced}, ${SYNCED_TO}, has: it is older`
export const doctorUnpacked = 'Unpacked integrations'
export const doctorUnpackedOff = 'the synced Orivon has no Unpacked integrations: dev prints the from-source steps'
export const doctorUnpackedOn = `the synced Orivon loads a folder: ${LOAD_FOLDER}`
export const doctorSynced = 'Synced Orivon'
export const doctorSyncedAt = (commit: string, version: string | null): string => (version === null ? `Orivon at ${commit.slice(0, 9)} (no release)` : `Orivon ${version} (${commit.slice(0, 9)})`)
export const doctorSyncedNone = 'the compatibility table holds no entry'
export const doctorProject = 'Project'
export const doctorNoProject = (file: string): string => `no ${file} in this folder: the checks of a project folder are skipped`
export const doctorProjectAt = (folder: string): string => folder
export const doctorRuntime = 'Vendored runtime'
export const doctorRuntimeSame = (file: string): string => `${file} is the SDK's own copy`
export const doctorRuntimeDiffers = (file: string): string => `${file} differs from the SDK's own copy: copy it again`
export const doctorVisitor = 'Visitor page'
export const doctorVisitorSame = (folder: string): string => `${folder}/ holds the SDK's own copy of its seven files`
const andList = (items: readonly string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`)
/** `differ` and `missing` are files of the seven; a built folder is made again by `build`, any other copied again from the package. */
export const doctorVisitorDiffers = (folder: string, differ: readonly string[], missing: readonly string[], built: boolean): string => {
  const said = [
    ...(differ.length === 0 ? [] : [`${andList(differ)} ${differ.length === 1 ? 'differs' : 'differ'} from the SDK's own copy`]),
    ...(missing.length === 0 ? [] : [`${andList(missing)} ${missing.length === 1 ? 'is' : 'are'} missing`])
  ]
  return `${folder}/: ${said.join(' and ')}: ${built ? 'run orivon-sdk build again' : 'copy the seven files again from the gate/ folder of orivon-site'}`
}
export const doctorOut = 'working folder'
export const doctorOutOk = (path: string): string => `${path} can be written`
export const doctorOutFail = (path: string, reason: string): string => `${path} cannot be written: ${reason}`
export const doctorSummary = (checks: number, warnings: number, failures: number): string => `${counted(checks, 'check')}, ${counted(warnings, 'warning')}, ${counted(failures, 'failure')}`
