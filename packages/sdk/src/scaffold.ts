// A project written from a template: the files of `templates/<name>/` with the answers filled into the ones its
// `template.json` lists, the page runtime copied in beside them, and the rules an answer must meet before it is used.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { visitorBytes, visitorFileAt } from './bundle/visitor.ts'
import { isFields } from './findings.ts'
import { isClaimablePackageName } from './synced-store/rules.js'
import * as words from './words.ts'

/** The first folder of `folders` that exists, or the last when none does, so a message about a missing template names a real place. */
export function firstFolder (folders: readonly string[]): string {
  return folders.find((folder) => existsSync(folder)) ?? (folders.at(-1) as string)
}

/**
 * Where the templates are: beside `dist/` in an installed package, and at the root of the repository from source, which
 * is the folder the package copies in at release. The page runtime is the file the `orivon-integration` package holds,
 * found as any other package is, from source and installed alike.
 */
export const TEMPLATES_ROOT = firstFolder([
  fileURLToPath(new URL('../../templates/', import.meta.url)),
  fileURLToPath(new URL('../../../templates/', import.meta.url))
])
export const RUNTIME_COPY = pathToFileURL(createRequire(import.meta.url).resolve('orivon-integration'))
/** The runtime a Web3site's page imports: the file the `orivon-site` package holds, which a site template vendors as `vendor/orivon-site.js`. */
export const SITE_RUNTIME_COPY = pathToFileURL(createRequire(import.meta.url).resolve('orivon-site'))

export const TEMPLATE_FILE = 'template.json'
/** The flags `init` takes for itself: every other flag answers the question of a template, so no question may be keyed as one of these. */
export const INIT_FLAGS: { values: readonly string[], switches: readonly string[] } = { values: ['template'], switches: ['yes'] }
/** How often a person is asked again after an answer is refused or left empty; a script that wrote its answers ahead cannot correct one, so it is asked once. */
export const ASKS = 3
/** A file of the template folder that tests the template and is never part of a project written from it. */
const TEMPLATE_ONLY = [TEMPLATE_FILE, 'smoke.test.ts', 'smoke.test.mts', 'smoke.lock.json']
const PLACEHOLDER = /\{\{([A-Za-z]+)\}\}/g

export interface TemplatePrompt {
  key: string
  label: string
  default: string
  /** A regular expression source, matched with the `u` flag against the whole answer. */
  pattern?: string
  /** What an answer must be, in words, for the message that refuses one. */
  hint: string
}

/** What a template makes: a project whose manifest declares integrations, a Web3site, whose does not, a desktop app that needs its dependencies installed and a build before it packs, a project whose site an installed plugin builds, or a Linux program with windows. */
export const TEMPLATE_KINDS = ['integration', 'site', 'desktop', 'plugin', 'linux'] as const
export type TemplateKind = (typeof TEMPLATE_KINDS)[number]

export interface Template {
  name: string
  kind: TemplateKind
  description: string
  prompts: TemplatePrompt[]
  /** The files, relative to the template folder, that hold `{{key}}` placeholders: the only ones filled. */
  placeholders: string[]
  /** Where the page runtime is copied to, relative to the project. */
  vendor: string[]
  /** What `smoke` expects of the default answers. */
  smokeCid?: string
}

export type Answers = Record<string, string>

const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText)

function promptOf (raw: unknown): TemplatePrompt | undefined {
  if (!isFields(raw) || !isText(raw['key']) || !isText(raw['label']) || !isText(raw['default']) || !isText(raw['hint'])) return undefined
  if (raw['pattern'] !== undefined && !isText(raw['pattern'])) return undefined
  return { key: raw['key'], label: raw['label'], default: raw['default'], hint: raw['hint'], ...(isText(raw['pattern']) ? { pattern: raw['pattern'] } : {}) }
}

/** What `kind` a framework template's template.json says: `init` writes one in a folder with no project, never by `--template`. */
const FRAMEWORK_KIND = 'web3site'

/** Whether the template.json at `path` says it is a framework template. */
function isFrameworkTemplate (path: string): boolean {
  try {
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return isFields(raw) && raw['kind'] === FRAMEWORK_KIND
  } catch {
    return false
  }
}

/** The names of the templates `--template` takes under `root`: each folder that holds a `template.json` and is no framework template, in order. */
export function listTemplates (root: string = TEMPLATES_ROOT): string[] {
  try {
    return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, TEMPLATE_FILE)) && !isFrameworkTemplate(join(root, entry.name, TEMPLATE_FILE))).map((entry) => entry.name).sort()
  } catch {
    return []
  }
}

/** The template `name` under `root`, or why its `template.json` cannot be used. */
export function readTemplate (name: string, root: string = TEMPLATES_ROOT): { template: Template } | { reason: string } {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(join(root, name, TEMPLATE_FILE), 'utf8'))
  } catch (error) {
    return { reason: words.templateUnreadable((error as Error).message) }
  }
  const kind = TEMPLATE_KINDS.find((one) => isFields(raw) && raw['kind'] === one)
  if (!isFields(raw) || raw['name'] !== name || kind === undefined || !isText(raw['description']) || !Array.isArray(raw['prompts']) || !isTexts(raw['placeholders']) || !isTexts(raw['vendor'])) return { reason: words.templateShape }
  const prompts = raw['prompts'].map(promptOf)
  if (prompts.some((prompt) => prompt === undefined)) return { reason: words.templatePromptShape }
  const smoke = raw['smoke']
  const cid = isFields(smoke) && isText(smoke['cid']) ? smoke['cid'] : undefined
  return { template: { name, kind, description: raw['description'], prompts: prompts as TemplatePrompt[], placeholders: raw['placeholders'], vendor: raw['vendor'], ...(cid === undefined ? {} : { smokeCid: cid }) } }
}

/** What the targeted Orivon refuses of a namespace: the special-use top-level domains it keeps, the two-letter labels ISO 3166-1 holds, and the pattern a label must match to be routed. */
export interface ReservedNamespaces {
  domains: readonly string[]
  countries: readonly string[]
  labelPattern?: string
}

/** Rules about an answer that come from Orivon, by the prompt they apply to; each gives what is wrong, or nothing. */
const ANSWER_RULES: Readonly<Record<string, (value: string, reserved: ReservedNamespaces) => string | undefined>> = {
  package: (value) => (isClaimablePackageName(value) ? undefined : words.initPackageRefused(value)),
  namespace: (value, reserved) => {
    const label = value.replace(/^\./, '')
    if (reserved.domains.includes(label)) return words.initNamespaceReserved(value)
    if (reserved.countries.includes(label)) return words.initNamespaceCountry(value)
    return reserved.labelPattern !== undefined && !new RegExp(reserved.labelPattern).test(label) ? words.initNamespaceUnroutable(value) : undefined
  }
}

/** What is wrong with `value` as the answer to `prompt`, or undefined: one line, the prompt's pattern, then the rule of Orivon for its key. */
export function answerProblem (prompt: TemplatePrompt, value: string, reserved: ReservedNamespaces): string | undefined {
  if (/[\u0000-\u001f\u007f]/.test(value)) return words.initAnswerLine(prompt.key)
  if (prompt.pattern !== undefined && !new RegExp(prompt.pattern, 'u').test(value)) return words.initAnswer(prompt.key, value, prompt.hint)
  return ANSWER_RULES[prompt.key]?.(value, reserved)
}

function walkFiles (root: string, relative: string, found: string[]): void {
  for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
    const path = relative === '' ? entry.name : `${relative}/${entry.name}`
    if (entry.isDirectory()) walkFiles(root, path, found)
    else if (entry.isFile()) found.push(path)
  }
}

/** npm leaves a `.gitignore` out of every package, so a release stores each as `_gitignore` and the project written from it gets the name back. */
const PACKED_NAMES: Readonly<Record<string, string>> = { _gitignore: '.gitignore' }

/** The path in the project of the template file at `path`. */
export function projectPath (path: string): string {
  const slash = path.lastIndexOf('/') + 1
  return `${path.slice(0, slash)}${PACKED_NAMES[path.slice(slash)] ?? path.slice(slash)}`
}

/** The files a project written from the template holds, relative to the template folder, in order. */
export function projectFiles (templateDir: string): string[] {
  const found: string[] = []
  walkFiles(templateDir, '', found)
  return found.filter((path) => !TEMPLATE_ONLY.includes(path)).sort()
}

/** An answer as the file kind spells text: a JSON string's inside, or HTML text; any other kind takes it as it is. */
function spelled (path: string, value: string): string {
  if (path.endsWith('.json')) return JSON.stringify(value).slice(1, -1)
  if (path.endsWith('.html')) return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  return value
}

/** `text` with each `{{key}}` replaced by its answer; a key no answer holds is a fault of the template. */
export function fill (path: string, text: string, answers: Answers): string {
  return text.replace(PLACEHOLDER, (_whole, key: string) => {
    const answer = answers[key]
    if (answer === undefined) throw new Error(words.templateUnknownPlaceholder(path, key))
    return spelled(path, answer)
  })
}

/** What is wrong with the template folder itself: a listed file that is not there, a placeholder no prompt answers, one in a file not listed, a prompt key that cannot be a flag. */
export function templateProblems (templateDir: string, template: Template): string[] {
  const problems: string[] = []
  const keys = new Set(template.prompts.map((prompt) => prompt.key))
  const listed = new Set(template.placeholders)
  for (const path of template.placeholders) if (!existsSync(join(templateDir, path))) problems.push(words.templateListedMissing(path))
  for (const path of projectFiles(templateDir)) {
    const found = [...readFileSync(join(templateDir, path), 'utf8').matchAll(PLACEHOLDER)].map((match) => match[1] as string)
    if (found.length > 0 && !listed.has(path)) problems.push(words.templateNotListed(path))
    for (const key of new Set(found)) if (!keys.has(key)) problems.push(words.templateUnknownPlaceholder(path, key))
  }
  for (const prompt of template.prompts) {
    if (!/^[A-Za-z]+$/.test(prompt.key) || [...INIT_FLAGS.values, ...INIT_FLAGS.switches].includes(prompt.key)) problems.push(words.templatePromptKeyRefused(prompt.key))
    if (prompt.pattern !== undefined && !new RegExp(prompt.pattern, 'u').test(prompt.default)) problems.push(words.templateDefaultRefused(prompt.key, prompt.default))
  }
  return problems
}

/** Whether `path` is a folder with nothing in it but what a fresh repository holds (`INIT_FOLDER_KEEPS`), or does not exist yet. */
export function isEmptyFolder (path: string): boolean {
  if (!existsSync(path)) return true
  return statSync(path).isDirectory() && readdirSync(path).every((name) => words.INIT_FOLDER_KEEPS.includes(name))
}

/** How many files the folder `root` holds, folders under it included, and not the ones a repository keeps there. */
export function countFiles (root: string): number {
  const found: string[] = []
  walkFiles(root, '', found)
  return found.filter((path) => !words.INIT_FOLDER_KEEPS.includes(path.split('/')[0] as string)).length
}

/** The file name a site template vendors its runtime under, so `writeProject` copies `orivon-site` there, a file of its `gate/` folder to `orivon-gate/<name>`, and the integration runtime to every other vendor path. */
export const SITE_RUNTIME_FILE = 'orivon-site.js'

/** Writes the project into `target`. Throws when a file cannot be written or the template is at fault. */
export function writeProject (templateDir: string, template: Template, target: string, answers: Answers, runtimeCopy: string, siteRuntimeCopy: string = fileURLToPath(SITE_RUNTIME_COPY)): void {
  const files = projectFiles(templateDir)
  for (const path of files) {
    const source = join(templateDir, path)
    const to = join(target, projectPath(path))
    mkdirSync(dirname(to), { recursive: true })
    if (template.placeholders.includes(path)) writeFileSync(to, fill(path, readFileSync(source, 'utf8'), answers))
    else copyFileSync(source, to)
  }
  for (const path of template.vendor) {
    mkdirSync(dirname(join(target, path)), { recursive: true })
    const gate = visitorFileAt(path)
    if (gate !== undefined) writeFileSync(join(target, path), visitorBytes(gate))
    else copyFileSync(basename(path) === SITE_RUNTIME_FILE ? siteRuntimeCopy : runtimeCopy, join(target, path))
  }
}
