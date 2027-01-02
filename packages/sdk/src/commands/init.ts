// `orivon-sdk init <dir> --template <name>`: a new project written from a template, its bundle declared, ready for `check`.
import { fileURLToPath } from 'node:url'
import { basename, dirname, join, resolve } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { visitorFileAt, writeVisitorFiles } from '../bundle/visitor.ts'
import { picturesOf } from '../bundle/visitor-pictures.ts'
import { findTarget, loadCompat } from '../compat.ts'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { readManifest } from '../manifest-read.ts'
import { manifestPlaceholders } from '../rules/placeholder.ts'
import { diskSite } from '../site.ts'
import { readProject, siteOf } from '../project.ts'
import type { Io } from '../main.ts'
import { ASKS, INIT_FLAGS, RUNTIME_COPY, TEMPLATES_ROOT, answerProblem, countFiles, isEmptyFolder, listTemplates, readTemplate, templateProblems, writeProject } from '../scaffold.ts'
import type { Answers, ReservedNamespaces, Template, TemplatePrompt } from '../scaffold.ts'
import * as words from '../words.ts'
import { run as hash } from './hash.ts'
import { initDesktop } from './init-desktop.ts'
import { initInPlace } from './init-site.ts'
import { installIn } from './init-scaffold.ts'
import { packageManagerOf } from '../project-scripts.ts'
import { inviteProject } from './init-visitor.ts'

/**
 * `--template` and `--yes` are the command's own; every other flag is the key of a prompt the template holds, which `open` lets
 * through to be checked against it. With no folder and no template, `init` works in the current folder instead (`init-site.ts`),
 * where the other flags are `--framework` and `--lang` for a new project, and `--build`, `--output`, `--dev` and `--dev-url`.
 * `--desktop` adds a desktop app to the project in the current folder, and `--dry-run` names what that would write (`init-desktop.ts`).
 */
export const spec: CommandSpec = { ...INIT_FLAGS, switches: [...INIT_FLAGS.switches, 'desktop', 'dry-run'], positional: ['dir'], required: 0, open: true }

/**
 * What a question takes when nothing answers it: the template's default, except for the package name, which is the folder's own name after the
 * default's prefix (`com.acme.` and `my-names`) when that name is one label of a package name the browser takes. A browser lets one folder or
 * site hold a package name, so a default shared by every project would make the second one refused.
 */
function defaultOf (prompt: TemplatePrompt, folder: string, reserved: ReservedNamespaces): string {
  if (prompt.key !== 'package' || folder.includes('.')) return prompt.default
  const named = `${prompt.default.slice(0, prompt.default.lastIndexOf('.') + 1)}${folder}`
  return answerProblem(prompt, named, reserved) === undefined ? named : prompt.default
}

/** Each answer to a question of the template, from its flag, from whoever answers on the input (never with `--yes`), or its default; undefined once something is refused and said. */
async function collect (template: Template, flags: Record<string, string>, yes: boolean, folder: string, reserved: ReservedNamespaces, io: Io): Promise<Answers | undefined> {
  const answers: Answers = {}
  const asking = io.ask !== undefined && !yes
  const attempts = io.scripted === true ? 1 : ASKS
  for (const prompt of template.prompts) {
    const flagged = flags[prompt.key]
    const fallback = defaultOf(prompt, folder, reserved)
    let value = flagged ?? fallback
    let found = answerProblem(prompt, value, reserved)
    for (let asked = 0; flagged === undefined && asking && io.ask !== undefined && asked < attempts; asked += 1) {
      const given = await io.ask(words.initPrompt(prompt.label, fallback))
      if (given === undefined && io.scripted === true) break
      if (given === undefined) {
        io.out(words.findingLine(problem(prompt.key, words.initNoAnswer(prompt.key))))
        return undefined
      }
      value = given.trim() === '' ? fallback : given.trim()
      found = answerProblem(prompt, value, reserved)
      if (found === undefined) break
      io.out(words.findingLine(problem(prompt.key, found)))
    }
    if (found !== undefined) {
      if (!asking || flagged !== undefined) io.out(words.findingLine(problem(flagged === undefined ? prompt.key : `--${prompt.key}`, found)))
      return undefined
    }
    answers[prompt.key] = value
  }
  return answers
}

/** The addresses the answers left at a placeholder, which `check` warns of too: said here, where a flag skipped the question that would have shown them. */
function placeholdersOf (folder: string): Finding[] {
  const { project } = readProject(folder)
  const site = project === undefined ? undefined : siteOf(project).site
  if (site === undefined) return []
  const read = readManifest(diskSite(site.dir), site.name)
  return isFields(read.manifest) ? manifestPlaceholders(read.manifest) : []
}

/** Whether the project written in `folder` has a `build` script. */
function hasBuildScript (folder: string): boolean {
  const { project } = readProject(folder)
  const scripts = project?.packageJson?.['scripts']
  return isFields(scripts) && typeof scripts['build'] === 'string'
}

/**
 * What the visitor page of a project written from a template that carries it shows (`inviteProject`), with its two pictures copied into the
 * template's folder of the visitor page, whose tag names them; the lines it says. A template of an integration carries none, and gets none.
 */
function invite (template: Template, target: string, io: Io): string[] {
  const folder = template.vendor.find((path) => visitorFileAt(path) !== undefined)
  if (folder === undefined) return []
  const said: string[] = []
  const gate = inviteProject(target, { ...io, out: (line) => said.push(line) })
  if (gate !== undefined) writeVisitorFiles(join(target, dirname(dirname(folder))), picturesOf(target, gate))
  return said
}

/** `init` over the templates under `templatesRoot`. */
export async function initProject (parsed: Parsed, io: Io, templatesRoot: string): Promise<number> {
  const known = listTemplates(templatesRoot)
  const wanted = parsed.values['template']
  const dir = parsed.positional[0]
  if (parsed.switches.has('desktop') || parsed.switches.has('dry-run')) return initDesktop(parsed, io, templatesRoot)
  if (wanted === undefined && dir === undefined) return initInPlace(parsed, io, templatesRoot)
  if (dir === undefined) {
    io.err(words.usageError(words.missingArgument('init', 'dir')))
    return 2
  }
  if (wanted === undefined || !known.includes(wanted)) {
    io.err(words.usageError(wanted === undefined ? words.initNeedsTemplate(known) : words.initUnknownTemplate(wanted, known)))
    return 2
  }
  const read = readTemplate(wanted, templatesRoot)
  if ('reason' in read) {
    io.out(words.findingLine(problem(wanted, words.initTemplateBroken(wanted, read.reason))))
    return 1
  }
  const { template } = read
  const keys = template.prompts.map((prompt) => prompt.key)
  const unknown = Object.keys(parsed.values).find((flag) => !INIT_FLAGS.values.includes(flag) && !keys.includes(flag))
  if (unknown !== undefined) {
    io.err(words.usageError(words.initFlagUnknown(unknown, wanted, keys)))
    return 2
  }
  const target = resolve(io.cwd, dir)
  if (!isEmptyFolder(target)) {
    io.out(words.findingLine(problem(dir, words.initDirNotEmpty)))
    return 1
  }
  const templateDir = join(templatesRoot, wanted)
  const faults = templateProblems(templateDir, template)
  if (faults.length > 0) {
    io.out(words.findingLine(problem(wanted, words.initTemplateBroken(wanted, faults.join('; ')))))
    return 1
  }
  const targeted = findTarget(loadCompat())
  const reserved = { domains: targeted?.reservedTopLevelDomains ?? [], countries: targeted?.reservedTwoLetterLabels ?? [], ...(targeted?.namespaceLabelPattern === undefined ? {} : { labelPattern: targeted.namespaceLabelPattern }) }
  const answers = await collect(template, parsed.values, parsed.switches.has('yes'), basename(target), reserved, io)
  if (answers === undefined) return 1
  let invited: string[]
  try {
    writeProject(templateDir, template, target, answers, fileURLToPath(RUNTIME_COPY))
    invited = invite(template, target, io)
  } catch (error) {
    io.out(words.findingLine(problem(dir, words.initCannotWrite((error as Error).message))))
    return 1
  }
  // `hash` writes the bundle's own file, so the count is taken after it ran and said before what it printed.
  const hashing: string[] = []
  // A desktop app, a plugin's project and a Linux program have no site to declare until `build` has made it.
  const hashed = template.kind === 'desktop' || template.kind === 'plugin' || template.kind === 'linux' ? 0 : await hash({ values: {}, switches: new Set(), positional: [] }, { ...io, cwd: target, out: (line) => hashing.push(line) })
  io.out(words.initWrote(dir, template.name, countFiles(target)))
  for (const line of [...invited, ...hashing]) io.out(line)
  if (hashed !== 0) return hashed
  for (const finding of placeholdersOf(target)) io.out(words.findingLine(finding))
  if (template.kind === 'linux') {
    const manager = packageManagerOf({}, [])
    const installed = await installIn(target, manager, io)
    if (installed !== 0) return installed
    for (const line of words.initNextLinux(dir, manager)) io.out(line)
    return 0
  }
  for (const line of template.kind === 'desktop' ? words.initNextDesktop(dir) : template.kind === 'plugin' ? words.initNextPluginProject(dir, hasBuildScript(target)) : words.initNext(dir)) io.out(line)
  return 0
}

export const run = (parsed: Parsed, io: Io): Promise<number> => initProject(parsed, io, TEMPLATES_ROOT)
