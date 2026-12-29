// `orivon-sdk init` in the folder of a Linux program: orivon.json with its `linux` block and, where package.json lacks them,
// the `start` and `build` scripts.
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { Parsed } from '../args.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { listProject } from '../project-files.ts'
import { detectLinux, looseSources } from '../linux/detect.ts'
import type { Found } from '../linux/detect.ts'
import { linuxTool } from '../linux/parts.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { packageNameFor } from '../site-project.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'
import { ignoreFolders } from './init-ignore.ts'
import { installIn } from './init-scaffold.ts'
import { packageManagerOf } from '../project-scripts.ts'
import { mergeInto } from './init-plugin.ts'
import { inviteProject } from './init-visitor.ts'
import { readPackage } from './init-site.ts'

const FLAGS = ['libs', 'program', 'files']
const SYSTEM_NAMES = { meson: 'Meson', cmake: 'CMake', qmake: 'qmake', configure: 'configure', make: 'make' } as const
const SET_NAMES: Readonly<Record<string, string>> = { base: 'Wayland', gl: 'OpenGL ES', libgl: 'OpenGL', vulkan: 'Vulkan', x11: 'X11', sdl2: 'SDL 2', sdl3: 'SDL 3', gtk3: 'GTK 3', gtk4: 'GTK 4', qt6: 'Qt 6' }

interface Block { program?: string, files?: string, build?: true | { libs?: string[], program?: string } }

const isFolder = (path: string): boolean => existsSync(path) && statSync(path).isDirectory()

/** The block for what was found and the flags given, or what is wrong with a flag. */
function blockOf (found: Exclude<Found, { kind: 'wasi' }>, flags: Record<string, string>, root: string, known: readonly string[]): { block: Block } | { why: string } {
  const files = flags['files']
  if (files !== undefined && !isFolder(join(root, files))) return { why: words.linuxFilesMissing(files) }
  const named = files === undefined ? {} : { files }
  if (found.kind === 'program') return { block: { program: flags['program'] ?? found.program, ...named } }
  const libs = flags['libs']?.split(',').map((name) => name.trim()).filter((name) => name !== '')
  const unknown = libs?.find((name) => !known.includes(name))
  if (unknown !== undefined) return { why: words.linuxUnknownSet(unknown, known) }
  const program = flags['program']
  const build = libs === undefined && program === undefined ? true : { ...(libs === undefined ? {} : { libs }), ...(program === undefined ? {} : { program }) }
  return { block: { build, ...named } }
}

/** `init` in a Linux program's folder, or undefined for any other folder. */
export async function initLinux (parsed: Parsed, io: Io): Promise<number | undefined> {
  const root = io.cwd
  if (existsSync(join(root, words.PROJECT_FILE))) return undefined
  if (parsed.values['framework'] !== undefined || parsed.values['lang'] !== undefined) return undefined
  const read = readPackage(root)
  if ('reason' in read && !read.missing) return undefined
  const own: Fields | undefined = 'pkg' in read ? read.pkg : undefined
  const asked = parsed.values['program'] !== undefined || parsed.values['libs'] !== undefined
  const found = detectLinux(root, listProject(root), own ?? {}, asked)
  if (found === undefined) {
    const source = asked ? undefined : looseSources(listProject(root))
    if (source === undefined) return undefined
    io.out(words.findingLine(problem(source, words.linuxLooseSources)))
    return 1
  }
  if (found.kind === 'wasi') {
    io.out(words.findingLine(problem(found.program, words.linuxNotWasix(found.program))))
    return 1
  }
  const flag = Object.keys(parsed.values).find((one) => !FLAGS.includes(one))
  if (flag !== undefined) {
    io.err(words.usageError(words.linuxFlag(flag)))
    return 2
  }
  const tool = found.kind === 'build' || parsed.values['libs'] !== undefined ? await linuxTool() : undefined
  const made = blockOf(found, parsed.values, root, Object.keys(tool?.SETS ?? {}))
  if ('why' in made) {
    io.out(words.findingLine(problem(words.PROJECT_FILE, made.why)))
    return 1
  }
  const sets = found.kind === 'build' ? parsed.values['libs']?.split(',').map((name) => name.trim()).filter((name) => name !== '') ?? tool?.setsOf(root) ?? [] : []
  io.out(words.linuxFound(found.kind === 'build' ? SYSTEM_NAMES[found.system] : undefined, sets.map((name) => SET_NAMES[name] ?? name)))
  const older = found.kind === 'build' && parsed.values['libs'] === undefined ? tool?.olderOf(root) : undefined
  if (older !== undefined) io.out(words.linuxOlder(older))
  const added = mergeInto(
    mergeInto(own ?? { name: packageNameFor(basename(root)).name, version: '1.0.0', private: true }, { scripts: { start: 'orivon-sdk start', build: 'orivon-sdk build' } }).pkg,
    hasSdk(own) ? {} : { devDependencies: { 'orivon-sdk': `^${SDK_VERSION}` } }
  )
  const lines: string[] = []
  try {
    writeFileSync(join(root, words.PROJECT_FILE), `${JSON.stringify({ linux: made.block }, null, 2)}\n`, { flag: 'wx' })
    writeFileSync(resolve(root, 'package.json'), `${JSON.stringify(added.pkg, null, 2)}\n`)
    inviteProject(root, { ...io, out: (line) => lines.push(line) })
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  io.out(words.linuxWrote([words.PROJECT_FILE, 'package.json']))
  for (const line of lines) io.out(line)
  if (added.kept.length > 0) io.out(words.initPackageKept(added.kept))
  // A folder that is already there may hold sources, so only one a build makes is ignored.
  const ignored = ignoreFolders(root, ['dist', STATE_FOLDER, ...(found.kind === 'build' ? ['program', 'build'].filter((name) => !existsSync(join(root, name))) : [])])
  if (ignored.length > 0) io.out(words.initIgnored(ignored))
  const manager = packageManagerOf(added.pkg, listProject(root))
  // package.json is written above, so this never climbs to a folder above.
  const installed = await installIn(root, manager, io)
  if (installed !== 0) return installed
  for (const line of words.linuxNext(manager)) io.out(line)
  return 0
}

const hasSdk = (pkg: Fields | undefined): boolean => ['dependencies', 'devDependencies'].some((list) => isFields(pkg?.[list]) && Object.hasOwn(pkg?.[list] as Fields, 'orivon-sdk'))
