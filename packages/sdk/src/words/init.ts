// `init`: the questions, the refusals of an answer and of a template, and what is written.
import { PACKAGE_NAME_RULE, counted, list, shown } from './shared.ts'
import { NAMESPACE_EXAMPLE, namespaceCountry, namespaceReserved, namespaceUnroutable } from './integration.ts'

export const initNeedsTemplate = (known: readonly string[]): string => `init needs --template <name>; the templates are ${list(known, 'none')}`
export const initUnknownTemplate = (name: string, known: readonly string[]): string => `there is no template ${shown(name)}; the templates are ${list(known, 'none')}`
export const initTemplateBroken = (name: string, reason: string): string => `the template ${name} cannot be used: ${reason}`
/** The names a folder may hold and still be empty enough for `init`: what `git init` and a placeholder leave, none of which a template writes. */
export const INIT_FOLDER_KEEPS: readonly string[] = ['.git', '.gitattributes', '.gitkeep', '.keep']
export const initDirNotEmpty = `is not an empty folder: init writes into a folder that does not exist yet or holds nothing but ${INIT_FOLDER_KEEPS.join(', ')}`
export const initAnswer = (key: string, value: string, hint: string): string => `${key} ${shown(value)} is refused: it must be ${hint}`
export const initPackageRefused = (value: string): string => `package ${shown(value)} is not a package name an integration may take: ${PACKAGE_NAME_RULE}, not starting with "orivon." or with a number`
const NAMESPACE_OPEN = `use a label of your own, such as ${shown(NAMESPACE_EXAMPLE)}`
export const initNamespaceReserved = (value: string): string => `${namespaceReserved('namespace', value)}; ${NAMESPACE_OPEN}`
export const initNamespaceUnroutable = (value: string): string => `${namespaceUnroutable('namespace', value)}; ${NAMESPACE_OPEN}`
export const initNamespaceCountry = (value: string): string => `${namespaceCountry('namespace', value)}; ${NAMESPACE_OPEN}`
export const initPrompt = (label: string, fallback: string): string => `${label} [${fallback}]: `
export const initNoAnswer = (key: string): string => `no answer for ${key}: the input ended`
export const initWrote = (dir: string, template: string, files: number): string => `wrote ${dir} from the ${template} template · ${counted(files, 'file')}`
export const initNext = (dir: string): string[] => [`Next, in ${dir}:`, '  orivon-sdk check', '  orivon-sdk test', '  orivon-sdk dev']
export const initCannotWrite = (reason: string): string => `cannot write the project: ${reason}`
export const initAnswerLine = (key: string): string => `${key} must be one line of text`
export const initFlagUnknown = (flag: string, template: string, keys: readonly string[]): string => `--${flag} answers no question of the ${template} template, which asks ${list(keys.map((key) => `--${key}`), 'nothing')}`
export const templateUnreadable = (reason: string): string => `template.json cannot be read: ${reason}`
export const templateShape = 'template.json must hold name, description, prompts, placeholders and vendor, and name must be the folder\'s'
export const templatePromptShape = 'each prompt in template.json needs a key, a label, a default and a hint, and a pattern when it has one'
export const templateUnknownPlaceholder = (path: string, key: string): string => `${path} holds {{${key}}}, which no prompt of template.json answers`
export const templateListedMissing = (path: string): string => `template.json lists ${path} among the placeholders, and no such file is in the template`
export const templateNotListed = (path: string): string => `${path} holds placeholders and template.json does not list it, so init would copy them unfilled`
export const templatePromptKeyRefused = (key: string): string => `the prompt key ${shown(key)} must be letters only, and not template or yes: it is the flag --${key} and the placeholder {{${key}}}`
export const templateDefaultRefused = (key: string, value: string): string => `the default of ${key}, ${shown(value)}, does not match its own pattern`
