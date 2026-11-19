// `orivon-sdk init <dir> --template <name>`: a new project written from a template, its bundle declared, ready for `check`.
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { findTarget, loadCompat } from '../compat.ts'
import { problem } from '../findings.ts'
import type { Io } from '../main.ts'
import { RUNTIME_COPY, TEMPLATES_ROOT, answerProblem, isEmptyFolder, listTemplates, readTemplate, templateProblems, writeProject } from '../scaffold.ts'
import type { Answers, Template } from '../scaffold.ts'
import * as words from '../words.ts'
import { run as hash } from './hash.ts'

export const spec: CommandSpec = { values: ['template', 'package', 'name', 'namespace', 'codes'], switches: [], positional: ['dir'] }

/** The flags that answer a question, which are the keys of the prompts a template may hold. */
const ANSWER_FLAGS = ['package', 'name', 'namespace', 'codes']
/** How often a person is asked again after an answer is refused. */
const ASKS = 3

/** Each answer to a question of the template, from its flag, from the person at the keyboard, or its default; undefined once something is refused and said. */
async function collect (template: Template, flags: Record<string, string>, reserved: readonly string[], io: Io): Promise<Answers | undefined> {
  const answers: Answers = {}
  for (const prompt of template.prompts) {
    const flagged = flags[prompt.key]
    let value = flagged ?? prompt.default
    let found = answerProblem(prompt, value, reserved)
    for (let asked = 0; flagged === undefined && io.ask !== undefined && asked < ASKS; asked += 1) {
      const given = await io.ask(words.initPrompt(prompt.label, prompt.default))
      if (given === undefined) {
        io.out(words.findingLine(problem(prompt.key, words.initNoAnswer(prompt.key))))
        return undefined
      }
      value = given.trim() === '' ? prompt.default : given.trim()
      found = answerProblem(prompt, value, reserved)
      if (found === undefined) break
      io.out(words.findingLine(problem(prompt.key, found)))
    }
    if (found !== undefined) {
      if (io.ask === undefined || flagged !== undefined) io.out(words.findingLine(problem(flagged === undefined ? prompt.key : `--${prompt.key}`, found)))
      return undefined
    }
    answers[prompt.key] = value
  }
  return answers
}

/** `init` over the templates under `templatesRoot`. */
export async function initProject (parsed: Parsed, io: Io, templatesRoot: string): Promise<number> {
  const known = listTemplates(templatesRoot)
  const wanted = parsed.values['template']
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
  const unused = ANSWER_FLAGS.filter((key) => parsed.values[key] !== undefined && !template.prompts.some((prompt) => prompt.key === key))
  if (unused.length > 0) {
    io.err(words.usageError(words.initFlagUnused(unused[0] as string, wanted)))
    return 2
  }
  const dir = parsed.positional[0] as string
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
  const reserved = findTarget(loadCompat())?.reservedTopLevelDomains ?? []
  const answers = await collect(template, parsed.values, reserved, io)
  if (answers === undefined) return 1
  let files: number
  try {
    files = writeProject(templateDir, template, target, answers, fileURLToPath(RUNTIME_COPY))
  } catch (error) {
    io.out(words.findingLine(problem(dir, words.initCannotWrite((error as Error).message))))
    return 1
  }
  io.out(words.initWrote(dir, template.name, files))
  const hashed = await hash({ values: {}, switches: new Set(), positional: [] }, { ...io, cwd: target })
  if (hashed !== 0) return hashed
  for (const line of words.initNext(dir)) io.out(line)
  return 0
}

export const run = (parsed: Parsed, io: Io): Promise<number> => initProject(parsed, io, TEMPLATES_ROOT)
