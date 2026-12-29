// Which row of the table a project is: from the names of what is in its folder and its parsed package.json, nothing else.
import { isFields } from './findings.ts'
import type { Fields } from './findings.ts'
import { FRAMEWORKS } from './frameworks.ts'
import type { Detector, Framework } from './frameworks.ts'
import * as words from './words.ts'

const DEPENDENCY_LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']

/** Whether any dependency list of `pkg` names `name`. */
export function hasDependency (pkg: Fields, name: string): boolean {
  return DEPENDENCY_LISTS.some((list) => {
    const found = pkg[list]
    return isFields(found) && Object.hasOwn(found, name)
  })
}

/** Whether the listed `file` is what `pattern` names: the path itself, or a name at the root with any extension when the pattern ends in a dot. */
const named = (file: string, pattern: string): boolean => (pattern.endsWith('.') ? !file.includes('/') && file.length > pattern.length && file.startsWith(pattern) : file === pattern)

function matched (detector: Detector, files: readonly string[], pkg: Fields): string | undefined {
  if ('dependency' in detector) return hasDependency(pkg, detector.dependency) ? words.initByDependency(detector.dependency) : undefined
  const file = files.find((listed) => named(listed, detector.file))
  return file === undefined ? undefined : words.initByFile(file)
}

function applies (row: Framework, pkg: Fields): boolean {
  const scripts = pkg['scripts']
  if (row.unlessScript === undefined || !isFields(scripts) || !Object.hasOwn(scripts, row.unlessScript)) return true
  // The script `init` writes is this command itself, so it says nothing of how the project is built.
  return scripts[row.unlessScript] === 'orivon-sdk build'
}

/** The first row of the table that the project matches, or `'unknown'`. `files` are paths relative to the project folder, forward-slashed, down to one level of folders. */
export function detect (files: readonly string[], pkg: Fields): Framework | 'unknown' {
  return FRAMEWORKS.find((row) => applies(row, pkg) && row.detect.some((detector) => matched(detector, files, pkg) !== undefined)) ?? 'unknown'
}

/** What shows `row` in the project, in words: the dependency when there is one, else the file. */
export function detectedBy (row: Framework, files: readonly string[], pkg: Fields): string {
  const found = row.detect.map((detector) => matched(detector, files, pkg)).filter((by): by is string => by !== undefined)
  return found[0] ?? ''
}
