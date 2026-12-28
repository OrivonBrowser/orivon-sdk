// `orivon-sdk init` in a folder a plugin can start, such as one that holds a .jar: where the plugin is not installed yet, the
// command that installs it is said; an installed one asks its own questions, and what it answers is written into package.json.
// No other file of the project is changed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { Parsed } from '../args.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { initAnswerOf, initModules, suggestedFor } from '../plugins/init.ts'
import type { InitQuestion } from '../plugins/types.ts'
import { packageManagerOf, runInstalled } from '../project-scripts.ts'
import { ASKS } from '../scaffold.ts'
import { packageNameFor } from '../site-project.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'

const PACKAGE_FILE = 'package.json'
/** Folders a site's own page would stand in: a folder with one is a site, whatever else it holds. */
const PAGE_FOLDERS = ['', 'site', 'public', 'www', 'docs']

const ADD: Readonly<Record<string, string[]>> = { npm: ['install', '--save-dev'], pnpm: ['add', '-D'], yarn: ['add', '-D'], bun: ['add', '-d'] }

function packageAt (root: string): Fields | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(root, PACKAGE_FILE), 'utf8'))
    return isFields(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** Puts `changes` over `pkg`: an object's members are merged, everything else set only where the project has none. */
export function mergeInto (pkg: Fields, changes: Fields): { pkg: Fields, kept: string[] } {
  const out: Fields = structuredClone(pkg)
  const kept: string[] = []
  for (const [key, value] of Object.entries(changes)) {
    if (out[key] === undefined) out[key] = value
    else if (isFields(out[key]) && isFields(value)) {
      const into = out[key] as Fields
      for (const [member, memberValue] of Object.entries(value)) {
        if (into[member] === undefined) into[member] = memberValue
        else if (JSON.stringify(into[member]) !== JSON.stringify(memberValue)) kept.push(`${key}.${member}`)
      }
    } else if (JSON.stringify(out[key]) !== JSON.stringify(value)) kept.push(key)
  }
  return { pkg: out, kept }
}

/** The question of a plugin, answered by its flag, by whoever answers, or by its default; undefined once something is refused and said. */
function asker (parsed: Parsed, io: Io, used: Set<string>) {
  return async (question: InitQuestion): Promise<string | undefined> => {
    used.add(question.key)
    const flagged = parsed.values[question.key]
    const asking = io.ask !== undefined && !parsed.switches.has('yes') && flagged === undefined
    let value = flagged ?? question.fallback
    let wrong = question.check?.(value)
    for (let asked = 0; asking && asked < (io.scripted === true ? 1 : ASKS); asked += 1) {
      const given = await (io.ask as NonNullable<Io['ask']>)(words.initPrompt(question.label, question.fallback))
      if (given === undefined && io.scripted === true) break
      if (given === undefined) {
        io.out(words.findingLine(problem(question.key, words.initNoAnswer(question.key))))
        return undefined
      }
      value = given.trim() === '' ? question.fallback : given.trim()
      wrong = question.check?.(value)
      if (wrong === undefined) break
      io.out(words.findingLine(problem(question.key, wrong)))
    }
    if (wrong !== undefined) {
      io.out(words.findingLine(problem(flagged === undefined ? question.key : `--${question.key}`, wrong)))
      return undefined
    }
    return value
  }
}

/** The command that installs what is missing in `root` of the SDK and the plugin `spec`, or undefined when both are there. */
function installOf (root: string, files: readonly string[], name: string, spec: string | undefined): string | undefined {
  const present = (dependency: string): boolean => existsSync(join(root, 'node_modules', dependency, PACKAGE_FILE))
  const own = packageAt(root)
  const listed = isFields(own?.['devDependencies']) ? own['devDependencies'] : {}
  const wanted: string[] = []
  if (!present('orivon-sdk') && !Object.hasOwn(listed, 'orivon-sdk')) wanted.push(`orivon-sdk@^${SDK_VERSION}`)
  if (!present(name) || !Object.hasOwn(listed, name)) wanted.push(spec ?? name)
  if (wanted.length === 0) return undefined
  const manager = packageManagerOf(own ?? {}, files)
  return [manager, ...ADD[manager] as string[], ...wanted].join(' ')
}

/**
 * The start of a plugin's project in `io.cwd`, or undefined where no plugin, installed or suggested, takes this folder
 * (`files`, what it holds).
 */
export async function initPlugin (parsed: Parsed, root: string, files: readonly string[], io: Io): Promise<number | undefined> {
  if (PAGE_FOLDERS.some((folder) => existsSync(join(root, folder, 'index.html')))) return undefined
  const suggested = suggestedFor(files.filter((file) => !file.includes('/')))
  const found = await initModules(root, packageAt(root) ?? null)
  const taker = found.modules.find((one) => one.module.claims?.({ dir: root, files }) === true)
  if (taker === undefined && suggested === undefined) return undefined
  if (taker === undefined && suggested !== undefined) {
    io.out(words.initSuggested(suggested.what, suggested.name))
    const command = installOf(root, files, suggested.name, parsed.values['plugin'])
    if (command === undefined) {
      io.out(words.findingLine(problem(suggested.name, words.initPluginNoInit(found.broken.join('; ')))))
      return 1
    }
    for (const line of words.initPluginInstall(command)) io.out(line)
    return 1
  }
  const { name, module } = taker as NonNullable<typeof taker>
  const known = ['plugin', ...(module.flags ?? [])]
  const unknown = Object.keys(parsed.values).find((flag) => !known.includes(flag))
  if (unknown !== undefined) {
    io.err(words.usageError(words.initPluginFlag(unknown, name, module.flags ?? [])))
    return 2
  }
  const used = new Set<string>()
  let answer
  try {
    answer = initAnswerOf(await module.init({ dir: root, files, flags: parsed.values, interactive: io.ask !== undefined && !parsed.switches.has('yes'), ask: asker(parsed, io, used), say: (line) => io.out(line) }))
  } catch (error) {
    answer = (error as Error).message
  }
  if (typeof answer === 'string') {
    io.out(words.findingLine(problem(name, words.initPluginFailed(answer))))
    return 1
  }
  for (const finding of answer.findings ?? []) io.out(words.findingLine(finding))
  if ((answer.findings ?? []).some((finding) => finding.level === 'problem')) return 1
  const own = packageAt(root)
  const scripts = { scripts: { start: 'orivon-sdk start', build: 'orivon-sdk build' } }
  const added = mergeInto(mergeInto(own ?? { name: packageNameFor(basename(root)).name, version: '1.0.0', private: true }, scripts).pkg, answer.package ?? {})
  writeFileSync(resolve(root, PACKAGE_FILE), `${JSON.stringify(added.pkg, null, 2)}\n`)
  io.out(words.initWroteSite([PACKAGE_FILE]))
  if (added.kept.length > 0) io.out(words.initPackageKept(added.kept))
  for (const line of answer.lines ?? []) io.out(line)
  for (const line of words.initNextPlugin(runInstalled(packageManagerOf(added.pkg, files)))) io.out(line)
  return 0
}
