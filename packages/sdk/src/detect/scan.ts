// What one source file uses of Node's and Electron's modules and of the page's own APIs, read with TypeScript's parser so
// that a comment, a string or a type never counts: the load of each module where it is written, each member where the code
// reads it, the arguments of a call as the literals they fold to (with a note where one does not fold), and each `<webview>`
// tag. The page's APIs are `fetch`, `navigator` and `orivon`, reached as globals or through `window`. It also lists the other
// modules the file loads, for the crawl to follow. Where the text holds a template's expressions, a name there is read as
// the template reads it (`TemplateNames`). A server or a socket the code makes is followed through the names that hold it and
// through a property the file assigns it to (`held.ts`), the `.value` of a Vue `ref` or `shallowRef` and the `.current` of a
// React `useRef` among them, or through a variable Svelte's `$state` makes (`cells.ts`); `a || made` and `a ?? made` stand for
// the object made there, the one the code opens where it is given none. A datagram socket the code sends on and never binds
// is bound by Node to port 0 on every interface at its first send: the scan gives that bind, a use of `Socket.bind` with no
// argument, at that send. A session that `session.fromPartition` or `fromPath` answers, and the session of a window's
// `webContents`, is followed the same way, and its members are named under `session`, as the default session's are. A
// static read: a computed key, a require of a variable or a module passed in as a parameter is not seen.
import { builtinModules } from 'node:module'
import ts from 'typescript'
import { noteOf } from './args.ts'
import type { ArgNote, NoteContext, UseNotes } from './args.ts'
import { empties, folded, inner, keyOf } from './fold.ts'
import type { FoldContext } from './fold.ts'
import { forkScript } from './fork-call.ts'
import type { ScannedFork } from './fork-call.ts'
import { chainKey, heldIn, isChain } from './held.ts'
import type { Chain } from './held.ts'
import { scopesOf } from './scope.ts'
import { parseSource } from './source.ts'
import { inLargerString, isString, jsxTag, stringTags } from './tags.ts'
import type { Tag } from './tags.ts'
import type { Literal } from './types.ts'
import { walk } from './walk.ts'

export interface ScannedUse {
  module: string
  member: string | null
  args: Literal[]
  /** From 1, as an editor counts them. */
  line: number
  column: number
  /** What there is to say of the arguments that do not fold; absent when there is nothing. */
  notes?: UseNotes
}

/** A module the file loads that is neither Node's nor Electron's, where it is loaded. */
export interface ScannedImport { specifier: string, line: number, column: number }

export interface FileScan {
  uses: ScannedUse[]
  imports: ScannedImport[]
  /** Where the file loads a module by a name it computes as it runs (`require(name)`, `import(\`./${part}.js\`)`); absent when it has none. */
  computed?: { line: number, column: number }[]
  /** The scripts the file starts with `child_process.fork`, each with what the call writes of its path; absent when it starts none. */
  forks?: ScannedFork[]
  /** The line of the first `addModule`, which loads a module into a worklet; absent when the file has none. */
  worklet?: number
  /** Whether the file makes an address of a `Blob` (`URL.createObjectURL`); absent when it does not. */
  blobAddress?: true
}

/** The bare names of built-ins that mean a package of the same name where the file stands, as a set answers. */
export interface PackageNames { has: (specifier: string) => boolean }

export interface ScanOptions {
  /** Given the tree the text is parsed into, for a caller that reads the code further. */
  tree?: ((tree: ts.SourceFile) => void) | undefined
  /** The names that mean a package: a bare `buffer` among them is that package, not Node's module. */
  packages?: PackageNames
  /** The literal a module of the project exports under `name`: a constant one import away. */
  imported?: (specifier: string, name: string) => Literal | undefined
  /** The parts of the text that are a template's expressions, and how a name is read there. */
  template?: TemplateNames | undefined
}

interface Span { start: number, end: number }

/**
 * How a template reads a name in its expressions (`spans`): what the expression itself declares, then what the file declares
 * (`'file'`) or only what `names` gives, each name to the place of the expression it stands for. A name the template does not
 * have is nothing, never a global of the page.
 */
export interface TemplateNames { spans: readonly Span[], names: 'file' | ReadonlyMap<string, Span> }

/**
 * What a name stands for: a module as the code names it (`null` for the page's globals), the members read off it, and
 * whether it is an object a call made. An Electron object the scan follows only to reach a session (a window or a
 * `webContents`) has no path and says what it holds in `holds`.
 */
interface Ref { specifier: string | null, path: readonly string[], made: boolean, origin?: ts.Node, holds?: Holds }

/** What an Electron object the scan holds is: a window or a view (it has a `webContents`), or a `webContents` (it has a `session`). */
type Holds = 'window' | 'contents'

/** What the code does with the datagram socket one call made: where it sends, and whether it binds it. */
interface SocketUse { sends: ScannedUse[], bound: boolean }

const NODE_BUILTINS = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))
const PROMISES = new Set(['fs', 'dns', 'stream', 'timers', 'readline'])
const ELECTRON = /^(?:electron(?:\/(?:main|renderer|common|utility))?|@electron\/remote(?:\/(?!main$).*)?)$/
/** The main side of `@electron/remote`, which is a module of its own: what it holds is not `electron`'s. */
export const REMOTE_MAIN = '@electron/remote/main'
const MEMBER_DEPTH = 4
const MAX_DEPTH = 32
/** The page's global objects, and the globals of the page read as uses. */
const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self'])
const PAGE_GLOBALS = new Set(['fetch', 'navigator', 'orivon'])
/** The packages whose `getOrivon()` answers the page's `orivon`, and whose export `orivon` is it. */
const ORIVON_PACKAGES = new Set(['orivon-site', 'orivon-sdk'])

/** Calls and constructors whose answer has methods of its own, by module and member: `http.createServer()` answers a `Server`, so its `listen` is `Server.listen`. */
const MADE: Readonly<Record<string, string>> = {
  'net.createServer': 'Server',
  'net.Server': 'Server',
  'http.createServer': 'Server',
  'http.Server': 'Server',
  'https.createServer': 'Server',
  'https.Server': 'Server',
  'tls.createServer': 'Server',
  'tls.Server': 'Server',
  'http2.createServer': 'Server',
  'http2.createSecureServer': 'Server',
  'net.Socket': 'Socket',
  'net.connect': 'Socket',
  'net.createConnection': 'Socket',
  'dgram.createSocket': 'Socket',
  'dgram.Socket': 'Socket'
}

/**
 * What a call or a `new` of Electron's own answers that the scan follows to a session, by the member it calls: a session is named
 * as the default session's members are, under `session`; a window or a view holds a `webContents`, and a `webContents` a session.
 */
const ELECTRON_MADE: Readonly<Record<string, 'session' | Holds>> = {
  'session.fromPartition': 'session',
  'session.fromPath': 'session',
  BrowserWindow: 'window',
  'BrowserWindow.getFocusedWindow': 'window',
  'BrowserWindow.fromId': 'window',
  'BrowserWindow.fromWebContents': 'window',
  BrowserView: 'window',
  WebContentsView: 'window',
  'webContents.getFocusedWebContents': 'contents',
  'webContents.fromId': 'contents'
}

/**
 * The module a use names for a specifier: Node's without `node:` (`fs`, `fs/promises`), `electron` for each of Electron's and
 * for `@electron/remote`, `@electron/remote/main` as it is, undefined for anything else.
 */
export function moduleOf (specifier: string, packages: PackageNames): string | undefined {
  if (specifier.startsWith('node:')) return specifier.slice('node:'.length)
  if (specifier === REMOTE_MAIN) return REMOTE_MAIN
  if (ELECTRON.test(specifier)) return 'electron'
  return NODE_BUILTINS.has(specifier) && !specifier.startsWith('_') && !packages.has(specifier) ? specifier : undefined
}

/** The modules a use of the page's own functions names: a browser has them, so none needs the runtime of Node's modules. */
export const PAGE_MODULES: ReadonlySet<string> = new Set(['web', 'orivon'])

/** The use a read of a page global is: `web` for `fetch` and `navigator`'s members, `orivon` for `orivon`'s. */
function pageMember (path: readonly string[]): { module: string, member: string } | undefined {
  const [root, ...rest] = path
  if (root === 'fetch' || (root === 'navigator' && rest.length > 0)) return { module: 'web', member: path.slice(0, MEMBER_DEPTH).join('.') }
  return root === 'orivon' && rest.length > 0 ? { module: 'orivon', member: rest.slice(0, MEMBER_DEPTH).join('.') } : undefined
}

/** The module and member a use of `ref` is: `fs.promises.readFile` is the `readFile` of `fs/promises`, a method of a made object carries its class. */
function memberOf (module: string, ref: Ref): { module: string, member: string } | undefined {
  const [first, second] = ref.path
  if (first === undefined || (ref.made && second === undefined)) return undefined
  if (module === 'electron') return { module, member: ref.path.slice(0, MEMBER_DEPTH).join('.') }
  if (ref.made) return { module, member: `${first}.${second ?? ''}` }
  if (first === 'promises' && second !== undefined && PROMISES.has(module)) return { module: `${module}/promises`, member: second }
  return { module, member: first }
}

/**
 * `require('x')`, `window.require('x')` or `import('x')`: the specifier, as written or as a constant that folds to it, and
 * `null` for a name the code computes as it runs; and whether it is an `import()`.
 */
function loadOf (call: ts.CallExpression, fold: FoldContext): { specifier: string | null, dynamic: boolean } | undefined {
  const callee = call.expression
  const dynamic = callee.kind === ts.SyntaxKind.ImportKeyword
  const required = (ts.isIdentifier(callee) && callee.text === 'require') ||
    (ts.isPropertyAccessExpression(callee) && callee.name.text === 'require' && ts.isIdentifier(callee.expression) && GLOBAL_OBJECTS.has(callee.expression.text))
  const first = call.arguments[0]
  if ((!dynamic && !required) || first === undefined || ts.isSpreadElement(first)) return undefined
  const name = ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first) ? first.text : folded(first, fold)
  return { specifier: typeof name === 'string' ? name : null, dynamic }
}

/** An import or re-export that brings in types alone, which the build erases. */
function typesOnly (node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(node)) {
    const clause = node.exportClause
    return node.isTypeOnly || (clause !== undefined && ts.isNamedExports(clause) && clause.elements.length > 0 && clause.elements.every((element) => element.isTypeOnly))
  }
  const clause = node.importClause
  if (clause === undefined) return false
  const named = clause.namedBindings
  return clause.isTypeOnly || (clause.name === undefined && named !== undefined && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((element) => element.isTypeOnly))
}

/** The module an import names; a JSDoc `@import` brings in types alone. */
const moduleRef = (declaration: ts.ImportDeclaration | ts.JSDocImportTag): Ref | undefined =>
  ts.isImportDeclaration(declaration) && ts.isStringLiteral(declaration.moduleSpecifier) ? { specifier: declaration.moduleSpecifier.text, path: [], made: false } : undefined

/** Whether `name` stands where a value is read: not a declaration's or a property's own name, and not the start of a chain, which is read whole. */
function readAsValue (name: ts.Identifier): boolean {
  const parent = name.parent
  if (isChain(parent) && parent.expression === name) return false
  if ('name' in parent && parent.name === name && !ts.isShorthandPropertyAssignment(parent)) return false
  if ((ts.isBindingElement(parent) || ts.isImportSpecifier(parent)) && parent.propertyName === name) return false
  return !ts.isExportSpecifier(parent) && !ts.isQualifiedName(parent)
}

/** Whether a node is written inside a type, which the build erases; each ancestor is climbed past once. */
function typeReader (): (node: ts.Node) => boolean {
  const known = new Map<ts.Node, boolean>()
  return (node) => {
    const passed: ts.Node[] = []
    let found = false
    for (let at = node.parent; !ts.isSourceFile(at); at = at.parent) {
      const answered = known.get(at)
      if (answered !== undefined) {
        found = answered
        break
      }
      passed.push(at)
      if (ts.isTypeNode(at) && !ts.isExpressionWithTypeArguments(at)) {
        found = true
        break
      }
    }
    for (const one of passed) known.set(one, found)
    return found
  }
}

/** The uses and loads of `text`, the source of `file`, whose extension says how it is parsed (a page's text is read as JavaScript). */
export function scanSource (text: string, file: string, options: ScanOptions = {}): FileScan {
  const packages = options.packages ?? new Set<string>()
  const template = options.template
  const tree = parseSource(text, file)
  const scopes = scopesOf({ boundElsewhere: template !== undefined })
  const inType = typeReader()
  const uses: ScannedUse[] = []
  const imports: ScannedImport[] = []
  const computed: { line: number, column: number }[] = []
  const forks: ScannedFork[] = []
  const declared = new Map<ts.Node, Ref | null>()
  /** The first value assigned to a variable declared with none. */
  const assigned = new Map<ts.Node, ts.Expression>()
  const held = heldIn(tree, scopes)
  /** What a property holds, by the values the file puts there: `null` while it is read. */
  const heldRefs = new Map<readonly ts.Expression[], Ref | null>()

  const placeAt = (position: number): { line: number, column: number } => {
    const { line, character } = tree.getLineAndCharacterOfPosition(position)
    return { line: line + 1, column: character + 1 }
  }
  const place = (node: ts.Node): { line: number, column: number } => placeAt(node.getStart(tree))

  const named = (ref: Ref | undefined): { module: string, member: string } | undefined => {
    if (ref === undefined) return undefined
    if (ref.specifier === null) return pageMember(ref.path)
    if (ORIVON_PACKAGES.has(ref.specifier)) return ref.path[0] === 'orivon' ? pageMember(ref.path) : undefined
    const module = moduleOf(ref.specifier, packages)
    return module === undefined ? undefined : memberOf(module, ref)
  }

  /** The object `call`, a call or a `new` of `callee`, makes; it is known by the node that made it. */
  const madeBy = (callee: Ref | undefined, call: ts.Node): Ref | undefined => {
    if (callee === undefined || callee.made || callee.specifier === null) return undefined
    if (ORIVON_PACKAGES.has(callee.specifier) && callee.path.join('.') === 'getOrivon') return { specifier: null, path: ['orivon'], made: false }
    const module = moduleOf(callee.specifier, packages)
    if (module === 'electron') {
      const given = ELECTRON_MADE[callee.path.join('.')]
      if (given !== undefined) return given === 'session' ? { specifier: callee.specifier, path: [given], made: true } : { specifier: callee.specifier, path: [], made: true, holds: given }
    }
    const made = module === undefined ? undefined : MADE[`${module}.${callee.path.join('.')}`]
    return made === undefined ? undefined : { specifier: callee.specifier, path: [made], made: true, origin: call }
  }

  /** What `key` read off `base` stands for: a member further down the path, or for a window the `webContents` it holds, and for that its `session`; nothing for any other member of either. */
  const reached = (base: Ref, key: string): Ref | undefined => {
    if (base.holds === undefined) return { ...base, path: [...base.path, key] }
    if (base.holds === 'window' && key === 'webContents') return { ...base, holds: 'contents' }
    return base.holds === 'contents' && key === 'session' ? { specifier: base.specifier, path: ['session'], made: true } : undefined
  }

  /** The template's expression that holds `node`, with how the template reads a name; none outside one. */
  const templateAt = (node: ts.Node): { span: Span, names: TemplateNames['names'] } | undefined => {
    const start = node.getStart(tree)
    const span = template?.spans.find((one) => one.start <= start && node.end <= one.end)
    return span === undefined || template === undefined ? undefined : { span, names: template.names }
  }

  /** The innermost node written from `span.start` to `span.end`. */
  const nodeAt = (span: Span): ts.Node | undefined => {
    let found: ts.Node | undefined
    walk(tree, (node) => {
      if (node.getStart(tree) > span.start || node.end < span.end) return 'skip'
      if (node.getStart(tree) === span.start && node.end === span.end) found = node
      return undefined
    })
    return found
  }

  /** What `name`, in the template's expression `span`, stands for. */
  const templateRef = (name: ts.Identifier, { span, names }: { span: Span, names: TemplateNames['names'] }, depth: number): Ref | undefined => {
    const declaration = scopes.declarationOf(name)
    const own = declaration !== undefined && declaration.getStart(tree) >= span.start && declaration.end <= span.end
    if (declaration !== undefined && (own || names === 'file')) return refOfDeclaration(declaration, depth + 1)
    const stands = names === 'file' ? undefined : names.get(name.text)
    const node = stands === undefined ? undefined : nodeAt(stands)
    return node !== undefined && ts.isExpression(node) ? refOf(node, depth + 1) : undefined
  }

  const refOf = (expression: ts.Expression, depth: number): Ref | undefined => {
    if (depth > MAX_DEPTH) return undefined
    const at = inner(expression, true)
    if (ts.isCallExpression(at)) {
      const load = loadOf(at, fold)
      if (load === undefined) return madeBy(refOf(at.expression, depth + 1), at)
      // An import() is a promise: only an awaited one stands for the module.
      return load.specifier === null || (load.dynamic && !ts.isAwaitExpression(inner(expression, false))) ? undefined : { specifier: load.specifier, path: [], made: false }
    }
    if (ts.isNewExpression(at)) return madeBy(refOf(at.expression, depth + 1), at)
    if (ts.isIdentifier(at)) {
      const inTemplate = templateAt(at)
      if (inTemplate !== undefined) return templateRef(at, inTemplate, depth)
      const declaration = scopes.declarationOf(at)
      if (declaration !== undefined) return refOfDeclaration(declaration, depth + 1)
      if (GLOBAL_OBJECTS.has(at.text)) return { specifier: null, path: [], made: false }
      return PAGE_GLOBALS.has(at.text) ? { specifier: null, path: [at.text], made: false } : undefined
    }
    if (ts.isBinaryExpression(at) && (at.operatorToken.kind === ts.SyntaxKind.BarBarToken || at.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)) {
      const made = refOf(at.right, depth + 1)
      return made?.made === true ? made : undefined
    }
    if (isChain(at)) {
      const base = refOf(at.expression, depth + 1)
      const key = chainKey(at)
      if (base === undefined || key === undefined) return base === undefined ? heldRef(at, depth) : undefined
      return reached(base, key) ?? heldRef(at, depth)
    }
    return undefined
  }

  /** The one made object that every value of `values` is, where one that empties it is left aside. */
  const madeIn = (values: readonly ts.Expression[], depth: number): Ref | undefined => {
    if (values.length === 0) return undefined
    const known = heldRefs.get(values)
    if (known !== undefined) return known ?? undefined
    heldRefs.set(values, null)
    let found: Ref | undefined
    for (const value of values) {
      if (empties(value)) continue
      const ref = refOf(value, depth + 1)
      const same = found === undefined || (ref?.specifier === found.specifier && ref.path.join('.') === found.path.join('.') && ref.holds === found.holds)
      if (ref?.made !== true || !same) {
        found = undefined
        break
      }
      found = ref
    }
    heldRefs.set(values, found ?? null)
    return found
  }

  /** The object a property holds: the one made object that every value the file puts there is, where one empties it aside. */
  const heldRef = (chain: Chain, depth: number): Ref | undefined => madeIn(held.valuesAt(chain), depth)

  const fromDeclaration = (declaration: ts.Node, depth: number): Ref | undefined => {
    if (ts.isImportClause(declaration)) return declaration.isTypeOnly ? undefined : moduleRef(declaration.parent)
    if (ts.isNamespaceImport(declaration)) return declaration.parent.isTypeOnly ? undefined : moduleRef(declaration.parent.parent)
    if (ts.isImportSpecifier(declaration)) {
      const clause = declaration.parent.parent
      const base = declaration.isTypeOnly || clause.isTypeOnly ? undefined : moduleRef(clause.parent)
      return base === undefined ? undefined : { ...base, path: [(declaration.propertyName ?? declaration.name).text] }
    }
    if (ts.isImportEqualsDeclaration(declaration)) {
      const reference = declaration.moduleReference
      if (declaration.isTypeOnly || !ts.isExternalModuleReference(reference) || !ts.isStringLiteral(reference.expression)) return undefined
      return { specifier: reference.expression.text, path: [], made: false }
    }
    if (ts.isVariableDeclaration(declaration)) {
      const values = held.valuesIn(declaration)
      const made = values === undefined ? undefined : madeIn(values, depth)
      if (made !== undefined) return made
      const value = declaration.initializer ?? assigned.get(declaration)
      return value === undefined ? undefined : refOf(value, depth)
    }
    if (ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent) && declaration.dotDotDotToken === undefined) {
      const key = declaration.propertyName === undefined ? (ts.isIdentifier(declaration.name) ? declaration.name.text : undefined) : keyOf(declaration.propertyName)
      const owner = declaration.parent.parent
      const base = ts.isVariableDeclaration(owner) && owner.initializer !== undefined ? refOf(owner.initializer, depth)
        : ts.isBindingElement(owner) ? refOfDeclaration(owner, depth) : undefined
      return base === undefined || key === undefined ? undefined : reached(base, key)
    }
    return undefined
  }

  const refOfDeclaration = (declaration: ts.Node, depth: number): Ref | undefined => {
    const known = declared.get(declaration)
    if (known !== undefined) return known ?? undefined
    declared.set(declaration, null)
    const ref = fromDeclaration(declaration, depth)
    declared.set(declaration, ref ?? null)
    return ref
  }

  const fold = { scopes, imported: options.imported }
  const notes: NoteContext = {
    ...fold,
    electronCalled: (call) => {
      const found = named(refOf(call.expression, 0))
      return found?.module === 'electron' ? found.member : undefined
    }
  }

  const loaded = (specifier: string, at: ts.Node): void => {
    const module = moduleOf(specifier, packages)
    if (module === undefined) imports.push({ specifier, ...place(at) })
    else uses.push({ module, member: null, args: [], ...place(at) })
  }

  /** A use with `args` folded, and a note for each that does not fold where there is one. */
  const record = (use: { module: string, member: string }, args: readonly ts.Expression[], at: { line: number, column: number }): ScannedUse => {
    const literals = args.map((arg) => (ts.isSpreadElement(arg) ? undefined : folded(arg, fold)))
    const noted = args.map((arg, index): ArgNote | null => (literals[index] !== undefined || ts.isSpreadElement(arg) ? null : noteOf(arg, notes) ?? null))
    const scanned: ScannedUse = { ...use, args: literals.map((value) => value ?? null), ...at, ...(noted.some((note) => note !== null) ? { notes: noted } : {}) }
    uses.push(scanned)
    return scanned
  }

  /** The datagram sockets the code makes, by the node that makes each. */
  const sockets = new Map<ts.Node, SocketUse>()

  /** A use of the member `ref` names, written at `at`, called with the arguments of `call` when it is one. */
  const used = (ref: Ref | undefined, at: ts.Node, callee: ts.Expression): void => {
    const use = named(ref)
    if (use === undefined) return
    const call = callee.parent
    const scanned = record(use, (ts.isCallExpression(call) || ts.isNewExpression(call)) && call.expression === callee ? [...(call.arguments ?? [])] : [], place(at))
    if (use.module === 'child_process' && use.member === 'fork' && ts.isCallExpression(call) && call.expression === callee) forks.push({ ...forkScript(call, fold), ...place(at) })
    if (ref?.origin === undefined || use.module !== 'dgram' || (use.member !== 'Socket.bind' && use.member !== 'Socket.send')) return
    const socket = sockets.get(ref.origin) ?? { sends: [], bound: false }
    sockets.set(ref.origin, socket)
    if (use.member === 'Socket.bind') socket.bound = true
    else socket.sends.push(scanned)
  }

  /** The bind Node makes at the first send of a socket the code never binds: port 0 on every interface, which is a bind with no argument. */
  const implicitBinds = (): ScannedUse[] => [...sockets.values()].filter((socket) => !socket.bound && socket.sends.length > 0).map((socket) => {
    const [first] = [...socket.sends].sort((a, b) => a.line - b.line || a.column - b.column)
    return { module: 'dgram', member: 'Socket.bind', args: [], line: first?.line ?? 1, column: first?.column ?? 1 }
  })

  const tagged = (tag: Tag | undefined): void => {
    if (tag !== undefined) uses.push({ module: 'web', member: 'webview', args: [tag.src], ...placeAt(tag.at), ...(tag.note === undefined ? {} : { notes: [tag.note] }) })
  }

  const assignments = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) {
      const declaration = scopes.declarationOf(node.left)
      if (declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer === undefined && !assigned.has(declaration)) assigned.set(declaration, node.right)
    }
  }

  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!typesOnly(node)) loaded(node.moduleSpecifier.text, node)
    } else if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference) && ts.isStringLiteral(node.moduleReference.expression)) {
      loaded(node.moduleReference.expression.text, node)
    } else if (ts.isCallExpression(node)) {
      const load = loadOf(node, fold)
      if (load?.specifier === null) computed.push(place(node))
      else if (load !== undefined) loaded(load.specifier, node)
    } else if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      tagged(jsxTag(node, fold, (expression) => noteOf(expression, notes), tree))
    } else if (isString(node) && !inLargerString(node) && !inType(node)) {
      for (const tag of stringTags(node, fold, tree)) tagged(tag)
    }
    if (isChain(node) && !(isChain(node.parent) && node.parent.expression === node)) {
      used(refOf(node, 0), ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression, node)
    } else if (ts.isIdentifier(node) && readAsValue(node)) {
      const ref = refOf(node, 0)
      if (ref !== undefined && !inType(node)) used(ref, node, node)
    }
  }

  options.tree?.(tree)
  walk(tree, assignments)
  walk(tree, visit)
  const byPlace = (a: { line: number, column: number }, b: { line: number, column: number }): number => a.line - b.line || a.column - b.column
  uses.push(...implicitBinds())
  return { uses: uses.sort(byPlace), imports: imports.sort(byPlace), ...(computed.length === 0 ? {} : { computed: computed.sort(byPlace) }), ...(forks.length === 0 ? {} : { forks: forks.sort(byPlace) }) }
}
