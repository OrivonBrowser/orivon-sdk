// The `linux` block of orivon.json: what a Linux program is and how it is built. `site.js` of the display checks what it
// serves; this reads the shape the SDK itself needs.
import { isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import * as words from '../words.ts'

export interface LinuxBuild {
  libs?: string[]
  kind?: 'fork' | 'eh'
  program?: string
  configure?: string[]
}

export interface LinuxSettings {
  program?: string
  args?: string[]
  files?: string
  env?: Record<string, string>
  alone?: string[]
  /** The program records: the site asks for the microphone. */
  microphone?: boolean
  /** Left out: built where the folder has a build system and no `program` is written. */
  build?: boolean | LinuxBuild
}

const KEYS = ['program', 'args', 'files', 'env', 'alone', 'microphone', 'build']
const BUILD_KEYS = ['libs', 'kind', 'program', 'configure']

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')
const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
const isTextMap = (value: unknown): value is Record<string, string> => isFields(value) && Object.values(value).every((one) => typeof one === 'string')

/** A path inside the project: relative, with no part that leads out. */
const isInside = (value: unknown): boolean => isText(value) && !value.startsWith('/') && !/^[a-zA-Z]:/.test(value) && !value.split(/[\\/]/).includes('..')

function check (at: string, value: unknown, right: boolean, wanted: string, file: string, findings: Finding[]): void {
  if (value !== undefined && !right) findings.push(problem(file, words.linuxShape(at, wanted, value)))
}

function unknown (value: Fields, keys: readonly string[], at: string, file: string, findings: Finding[]): void {
  for (const key of Object.keys(value)) if (!keys.includes(key)) findings.push(problem(file, words.linuxUnknown(at, key, keys)))
}

/** The `linux` key, or nothing once what is wrong with it is said. */
export function readLinux (raw: unknown, file: string, findings: Finding[]): LinuxSettings | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.projectObject('linux', raw)))
    return undefined
  }
  const before = findings.length
  unknown(raw, KEYS, 'linux', file, findings)
  check('linux.program', raw['program'], isInside(raw['program']), 'the path of a .wasm file inside this folder', file, findings)
  check('linux.files', raw['files'], isInside(raw['files']), 'the path of a folder inside this folder', file, findings)
  check('linux.args', raw['args'], isStrings(raw['args']), 'a list of strings', file, findings)
  check('linux.alone', raw['alone'], isStrings(raw['alone']), 'a list of file patterns', file, findings)
  check('linux.env', raw['env'], isTextMap(raw['env']), 'an object of names and strings', file, findings)
  check('linux.microphone', raw['microphone'], typeof raw['microphone'] === 'boolean', 'true or false', file, findings)
  const build = raw['build']
  if (build !== undefined && typeof build !== 'boolean') {
    if (!isFields(build)) findings.push(problem(file, words.linuxShape('linux.build', 'true, false or an object', build)))
    else {
      unknown(build, BUILD_KEYS, 'linux.build', file, findings)
      check('linux.build.libs', build['libs'], isStrings(build['libs']), 'a list of set names', file, findings)
      check('linux.build.configure', build['configure'], isStrings(build['configure']), 'a list of strings', file, findings)
      check('linux.build.program', build['program'], isText(build['program']), 'the name of a program', file, findings)
      check('linux.build.kind', build['kind'], build['kind'] === 'fork' || build['kind'] === 'eh', '"fork" or "eh"', file, findings)
    }
  }
  return findings.length > before ? undefined : raw as LinuxSettings
}
