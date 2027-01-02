// What a Next.js project still lacks for the SDK's build, read from its files before Next.js runs: one problem for each setting,
// with the file, the line where it goes when the file shows one, and the line to add. The settings: `withOrivon(...)` around the
// export of `next.config.*`, `output: 'export'`, neither `cacheComponents` nor `partialPrefetching` (a static export stops with
// either), and `orivon-sdk` in package.json, which the configuration imports `withOrivon` from. `images: { unoptimized: true }` is
// never asked for: `withOrivon` sets it (`next-config.ts`). The configuration is read with TypeScript's parser, loaded when a check
// runs and never when Next.js loads `withOrivon`. What the file does not show whole (an export read from another file of the
// project, an `output` computed or spread in) is not asked for: Next.js runs, and the adapter names what it lacked after.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type TypeScript from 'typescript'
import { sourceFileOf } from '../detect/parse-file.ts'
import { walk, walkBelow } from '../detect/walk.ts'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'

type Ts = typeof TypeScript
type Node = TypeScript.Node
type ObjectLiteral = TypeScript.ObjectLiteralExpression

/** The names Next.js reads a configuration from, in the order it looks for them. */
const CONFIG_FILES = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.mts']
/** The name a project with no configuration is told to write one under: a file Next.js reads as a module whatever the package says. */
export const NO_CONFIG = 'next.config.mjs'
export const WRAPPER = 'withOrivon'
/** The package `withOrivon` is imported from, and the module of it that holds `withOrivon`. */
const SDK_PACKAGE = 'orivon-sdk'
const PLUGIN = `${SDK_PACKAGE}/next`
const OUTPUT = 'output'
const EXPORT = 'export'
/** The settings a static export stops with, each asked to be removed where the configuration sets it to `true`. */
const REFUSED = ['cacheComponents', 'partialPrefetching'] as const
const PACKAGE_FILE = 'package.json'
const DEPENDENCY_LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
/** How long an exported expression may be for the line to add to carry it as it is written. */
const SHOWN_LENGTH = 60
/** What the line to add names an object that is too long to carry, and any other configuration it cannot carry. */
const SOME_OBJECT = '{ ... }'
const SOME_CONFIG = 'nextConfig'
/** The configuration a project with none is told to export. */
const FIRST_CONFIG = `{ ${OUTPUT}: '${EXPORT}' }`

/** The project's configuration file, by name. */
export const configOf = (project: Project): string | undefined => CONFIG_FILES.find((name) => existsSync(join(project.dir, name)))

/** What the configuration file shows, as far as it shows it. */
interface Reading {
  /** The statement that exports the configuration: its line, what the line to add calls the configuration, and whether it is CommonJS. */
  exported?: { line: number, shown: string, commonJs: boolean }
  /** Whether what is exported is read from another file of the project, which this one does not show. */
  elsewhere: boolean
  /** Whether the file uses `withOrivon` anywhere but where it brings it in: the adapter says so after Next.js runs when the export does not pass through it. */
  wrapped: boolean
  /** The module `withOrivon` is imported or required from, when the file names one. */
  from?: string
  /** The objects the configuration is, where the export leads to each; undefined where the file does not show it whole. */
  objects?: ObjectLiteral[]
  lineOf (node: Node): number
}

const isRelative = (specifier: string): boolean => /^(?:\.{1,2}\/|\/|file:)/.test(specifier)

/** The text of a property's name, for a name written as a word or a string. */
function nameOf (ts: Ts, name: TypeScript.PropertyName | TypeScript.BindingName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined
}

/** `node` without the parentheses, type assertions and `await` around it. */
function unwrapped (ts: Ts, node: Node): Node {
  let inner = node
  while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isSatisfiesExpression(inner) || ts.isTypeAssertionExpression(inner) || ts.isNonNullExpression(inner) || ts.isAwaitExpression(inner)) inner = inner.expression
  return inner
}

/** The module `call` requires, when it is `require('<module>')`. */
function requiredBy (ts: Ts, call: TypeScript.CallExpression): string | undefined {
  const [first] = call.arguments
  return ts.isIdentifier(call.expression) && call.expression.text === 'require' && first !== undefined && ts.isStringLiteralLike(first) ? first.text : undefined
}

/** Whether `name` is where a binding is made (an import, a declaration, a parameter, a key), not a use of it. */
function names (ts: Ts, name: TypeScript.Identifier): boolean {
  const { parent } = name
  return ts.isImportSpecifier(parent) || ts.isImportClause(parent) || ts.isNamespaceImport(parent) || ts.isBindingElement(parent) || ts.isParameter(parent) ||
    ((ts.isVariableDeclaration(parent) || ts.isFunctionDeclaration(parent) || ts.isPropertyAssignment(parent)) && parent.name === name)
}

/** The `return` statements of a function's body, leaving out those of a function inside it. */
function returnsOf (ts: Ts, body: TypeScript.Block): TypeScript.ReturnStatement[] {
  const found: TypeScript.ReturnStatement[] = []
  walkBelow(body, (node) => {
    if (!ts.isReturnStatement(node)) return ts.isFunctionLike(node) ? 'skip' : undefined
    found.push(node)
    return 'skip'
  })
  return found
}

function isModuleExports (ts: Ts, node: Node): boolean {
  return ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'module' && node.name.text === 'exports'
}

/** The configuration file `text`, named `file`, as far as it shows how its export is made. */
function readConfig (ts: Ts, text: string, file: string): Reading {
  const tree = sourceFileOf(ts, file, text, /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS)
  const lineOf = (node: Node): number => tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1
  // Each name declared in the file, in any scope, with what it is declared as: a name declared twice is left unread.
  const declared = new Map<string, Node | null>()
  const declare = (name: string, value: Node | null): void => { declared.set(name, declared.has(name) ? null : value) }
  const imported = new Map<string, string>()
  const reading: Reading = { elsewhere: false, wrapped: false, lineOf }
  walk(tree, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) declare(node.name.text, node.initializer ?? null)
    if (ts.isFunctionDeclaration(node) && node.name !== undefined) declare(node.name.text, node)
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text
      const clause = node.importClause
      if (clause?.name !== undefined) imported.set(clause.name.text, specifier)
      const bindings = clause?.namedBindings
      if (bindings !== undefined && ts.isNamespaceImport(bindings)) imported.set(bindings.name.text, specifier)
      if (bindings !== undefined && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          imported.set(element.name.text, specifier)
          if ((element.propertyName ?? element.name).text === WRAPPER) reading.from = specifier
        }
      }
    }
    if (ts.isCallExpression(node)) {
      const required = requiredBy(ts, node)
      if (required !== undefined) {
        const parent = node.parent
        if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) imported.set(parent.name.text, required)
        if (ts.isVariableDeclaration(parent) && ts.isObjectBindingPattern(parent.name) && parent.name.elements.some((element) => nameOf(ts, element.propertyName ?? element.name) === WRAPPER)) reading.from = required
        if (ts.isPropertyAccessExpression(parent) && parent.name.text === WRAPPER) reading.from = required
      }
    }
    if (ts.isIdentifier(node) && node.text === WRAPPER && !names(ts, node)) reading.wrapped = true
  })

  let exported: Node | undefined
  const exportsAs = (node: Node, statement: Node, commonJs: boolean): void => {
    exported = node
    reading.exported = { line: lineOf(statement), shown: shownOf(node), commonJs }
  }
  const shownOf = (node: Node): string => {
    if (ts.isFunctionDeclaration(node)) return node.name?.text ?? SOME_CONFIG
    const written = node.getText(tree)
    if (!written.includes('\n') && written.length <= SHOWN_LENGTH) return written
    return ts.isObjectLiteralExpression(unwrapped(ts, node)) ? SOME_OBJECT : SOME_CONFIG
  }
  for (const statement of tree.statements) {
    if (ts.isExportAssignment(statement)) exportsAs(statement.expression, statement, statement.isExportEquals === true)
    else if (ts.isFunctionDeclaration(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) exportsAs(statement, statement, false)
    else if (ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) && statement.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken && isModuleExports(ts, statement.expression.left)) exportsAs(statement.expression.right, statement, true)
    else if (ts.isExportDeclaration(statement) && statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) {
      const element = statement.exportClause.elements.find((one) => one.name.text === 'default')
      if (element === undefined) continue
      if (statement.moduleSpecifier !== undefined) reading.elsewhere = true
      else exportsAs(element.propertyName ?? element.name, statement, false)
    }
  }
  if (exported === undefined) {
    if (!reading.elsewhere) reading.objects = []
    return reading
  }

  // Whether the value `node` makes comes, through the file's own declarations, from another file of the project. What an object
  // holds is not followed: an object is the configuration itself.
  const reachesElsewhere = (from: Node): boolean => {
    const seen = new Set<Node>()
    const values = [from]
    let reaches = false
    for (let value = values.pop(); value !== undefined && !reaches; value = values.pop()) {
      walk(value, (node) => {
        if (ts.isObjectLiteralExpression(node)) return 'skip'
        if (!ts.isIdentifier(node)) return undefined
        const specifier = imported.get(node.text)
        if (specifier !== undefined) {
          reaches = isRelative(specifier)
          return reaches ? 'stop' : 'skip'
        }
        const named = declared.get(node.text)
        if (named !== undefined && named !== null && !seen.has(named)) {
          seen.add(named)
          values.push(named)
        }
        return 'skip'
      })
    }
    return reaches
  }
  reading.elsewhere = reachesElsewhere(exported)

  // The objects the configuration is, following a name to its value, a call to its first argument and a function to what it returns.
  const objectsOf = (node: Node, seen: ReadonlySet<Node>): ObjectLiteral[] | undefined => {
    const inner = unwrapped(ts, node)
    if (ts.isObjectLiteralExpression(inner)) return [inner]
    if (ts.isIdentifier(inner)) {
      const value = declared.get(inner.text)
      return value === undefined || value === null || seen.has(value) ? undefined : objectsOf(value, new Set(seen).add(value))
    }
    if (ts.isCallExpression(inner)) {
      const [first] = inner.arguments
      return first === undefined || requiredBy(ts, inner) !== undefined ? undefined : objectsOf(first, seen)
    }
    if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner) || ts.isFunctionDeclaration(inner)) {
      const body = inner.body
      if (body === undefined) return undefined
      if (!ts.isBlock(body)) return objectsOf(body, seen)
      const returned = returnsOf(ts, body)
      const found: ObjectLiteral[] = []
      for (const one of returned) {
        const objects = one.expression === undefined ? undefined : objectsOf(one.expression, seen)
        if (objects === undefined) return undefined
        found.push(...objects)
      }
      return found.length === 0 ? undefined : found
    }
    return undefined
  }
  const objects = objectsOf(exported, new Set())
  return objects === undefined ? reading : { ...reading, objects }
}

/** The property `key` an object sets, and whether the object spreads in another, whose keys it cannot show. */
function propertyOf (ts: Ts, object: ObjectLiteral, key: string): { property?: TypeScript.ObjectLiteralElementLike, spread: boolean } {
  const property = object.properties.find((one) => one.name !== undefined && nameOf(ts, one.name) === key)
  return { ...(property === undefined ? {} : { property }), spread: object.properties.some((one) => ts.isSpreadAssignment(one)) }
}

/** What the configuration says of `output`: set to `'export'`, not readable here, or missing, with the line of the object or of another value written. */
type Output = { kind: 'set' } | { kind: 'unread' } | { kind: 'missing', line?: number, written?: string }

function outputOf (ts: Ts, reading: Reading): Output {
  const { objects } = reading
  if (objects === undefined) return { kind: 'unread' }
  let unread = false
  let other: { line: number, written: string } | undefined
  for (const object of objects) {
    const { property, spread } = propertyOf(ts, object, OUTPUT)
    if (property === undefined) {
      unread ||= spread
      continue
    }
    const value = ts.isPropertyAssignment(property) ? property.initializer : undefined
    if (value === undefined || !ts.isStringLiteralLike(value)) unread = true
    else if (value.text === EXPORT) return { kind: 'set' }
    else other ??= { line: reading.lineOf(property), written: value.getText() }
  }
  if (unread) return { kind: 'unread' }
  if (other !== undefined) return { kind: 'missing', ...other }
  const first = objects[0]
  return first === undefined ? { kind: 'missing' } : { kind: 'missing', line: reading.lineOf(first) }
}

/** Whether `pkg` names `name` in one of its dependency lists. */
const declares = (pkg: Record<string, unknown> | null, name: string): boolean => pkg !== null && DEPENDENCY_LISTS.some((list) => isFields(pkg[list]) && Object.hasOwn(pkg[list], name))

/** Whether the project has the module `specifier`, as Next.js would load it from the configuration. */
function resolves (project: Project, specifier: string): boolean {
  try {
    createRequire(join(project.dir, PACKAGE_FILE)).resolve(specifier)
    return true
  } catch {
    return false
  }
}

const at = (file: string, line: number | undefined): string => (line === undefined ? file : `${file}:${String(line)}`)

/**
 * The settings the project at `project` lacks for the SDK's Next.js build, each a problem that names the file, the line where it
 * goes when the file shows one, and the line to add; none for a project that lacks none.
 */
export async function nextSettingsMissing (project: Project): Promise<Finding[]> {
  const ts: Ts = (await import('typescript')).default
  const config = configOf(project)
  const file = config ?? NO_CONFIG
  const reading = readConfig(ts, config === undefined ? '' : readFileSync(join(project.dir, config), 'utf8'), file)
  const found: Finding[] = []
  if (!reading.wrapped && !reading.elsewhere) found.push(problem(at(file, reading.exported?.line), words.adaptersNextWrap(reading.exported?.shown ?? FIRST_CONFIG, reading.exported?.commonJs ?? false)))
  const output = outputOf(ts, reading)
  if (output.kind === 'missing') found.push(problem(at(file, output.line), output.written === undefined ? words.adaptersNextNoExport : words.adaptersNextOtherOutput(output.written)))
  for (const key of REFUSED) {
    const property = (reading.objects ?? []).map((object) => propertyOf(ts, object, key).property).find((one) => one !== undefined && ts.isPropertyAssignment(one) && one.initializer.kind === ts.SyntaxKind.TrueKeyword)
    if (property !== undefined) found.push(problem(at(file, reading.lineOf(property)), words.adaptersNextRemove(key)))
  }
  const specifier = reading.from ?? (reading.elsewhere ? undefined : PLUGIN)
  if (specifier !== undefined && specifier.split('/')[0] === SDK_PACKAGE && !declares(project.packageJson, SDK_PACKAGE) && !resolves(project, specifier)) {
    found.push(problem(PACKAGE_FILE, words.adaptersNextNoSdk(SDK_VERSION, file)))
  }
  return found
}
