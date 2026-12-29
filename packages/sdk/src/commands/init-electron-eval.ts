// The texts an expression of an Electron app's code may stand for, read across the project's own files: a path or an address
// a window loads, a folder a bundler config writes into. It goes further than `pathsOf` (`init-electron-paths.ts`): through a
// constant another file exports, a function of the project called with its arguments, a member of an object, a field of a
// class, a variable assigned later, and Node's and the browser's makers of addresses (`url.format`, `pathToFileURL`, `new URL`).
// A part no code writes out is a `HOLE`, so `file://${folder}/index.html#${route}` still says which page it names. Every way
// of a condition is taken: whoever asks holds each text against the files of the project.
import { dirname, join, normalize, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { inner, keyOf } from '../detect/fold.ts'
import { scopesOf } from '../detect/scope.ts'
import type { Scopes } from '../detect/scope.ts'
import { boundModule, requiredBy } from './init-electron-paths.ts'

/** What stands in a text for a part that cannot be read. */
export const HOLE = '\u0000'

export interface Module {
  file: string
  tree: ts.SourceFile
  scopes: Scopes
  /** The folder `__dirname` stands for in it when it runs. */
  dirname: string
}

export interface Program {
  /** The project's folder: what `process.cwd()` answers. */
  root: string
  /** What `app.getAppPath()` answers: the folder of the package.json the app is packaged with; the project's when left out. */
  appPath?: string
  /** The module `specifier` names from `from`, when it is a file of the project. */
  load: (specifier: string, from: string) => Module | undefined
  /** What a global no file declares stands for, such as the page's address Electron Forge puts in main. */
  globals: ReadonlyMap<string, string>
}

interface Env {
  mod: Module
  /** What each parameter is given in the call being read. */
  given: ReadonlyMap<ts.Node, At>
}

/** An expression and where it is read. */
interface At { node: ts.Expression, env: Env }
type Callable = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration | ts.GetAccessorDeclaration

const MAX_TEXTS = 12
const MAX_DEPTH = 14
/** Methods of a text or an address that give it back, near enough to tell which file it names. */
const SAME = new Set(['toString', 'href', 'pathname', 'path', 'trim', 'replace', 'replaceAll', 'normalize'])
/** Functions of one text that give the same file back. */
const PASSES = new Set(['String', 'encodeURI', 'decodeURI', 'slash', 'normalize', 'toString'])

export const moduleOf = (file: string, tree: ts.SourceFile, folder: string): Module => ({ file, tree, scopes: scopesOf(), dirname: folder })

const few = (texts: readonly string[]): string[] => [...new Set(texts)].slice(0, MAX_TEXTS)

/** The sides of a condition the released app may take, that one first: none that only its tests take. */
function sidesOf (node: ts.ConditionalExpression): ts.Expression[] {
  const asked = node.condition.getText()
  const unless = /!==?|^!/.test(asked)
  if (/['"]test['"]|\bis_?test/i.test(asked)) return [unless ? node.whenTrue : node.whenFalse]
  return /dev/i.test(asked) !== unless ? [node.whenFalse, node.whenTrue] : [node.whenTrue, node.whenFalse]
}

/** Every way of taking one text of each list, in order. */
function ways (lists: readonly (readonly string[])[]): string[][] {
  let made: string[][] = [[]]
  for (const list of lists) made = made.flatMap((parts) => (list.length === 0 ? [HOLE] : list).map((text) => [...parts, text])).slice(0, MAX_TEXTS)
  return made
}

export class Reader {
  readonly program: Program
  /** The steps left for one question: code that leads in circles ends as unknown. */
  #steps = 0

  constructor (program: Program) { this.program = program }

  /** Each text `node` of `mod` may stand for; none when nothing of it can be read. */
  texts (node: ts.Expression, mod: Module): string[] {
    this.#steps = 4000
    return few(this.#texts({ node, env: { mod, given: new Map() } }, 0)).filter((text) => text !== HOLE && text !== '')
  }

  /** The object literals `node` of `mod` may stand for, each with where it is read: an array's elements, what `defineConfig(...)` or a merge is given, what a function returns. */
  objects (node: ts.Expression, mod: Module): { object: ts.ObjectLiteralExpression, mod: Module }[] {
    this.#steps = 4000
    return this.#objects({ node, env: { mod, given: new Map() } }, 0, true).map(({ object, env }) => ({ object, mod: env.mod }))
  }

  /** What the key `key` of `object`, an object literal of `mod`, is given, each with the module it is read in. */
  at (object: ts.ObjectLiteralExpression, mod: Module, key: string): { node: ts.Expression, mod: Module }[] {
    this.#steps = 4000
    const owner = object.parent
    if (ts.isVariableDeclaration(owner) && ts.isIdentifier(owner.name)) return this.#memberOf({ node: owner.name, env: { mod, given: new Map() } }, key, 0).map(({ node, env }) => ({ node, mod: env.mod }))
    return this.#memberOf({ node: object, env: { mod, given: new Map() } }, key, 0).map(({ node, env }) => ({ node, mod: env.mod }))
  }

  /** The texts of the key `key` of `object`: its own, an array's elements and an object's values among them, holes left out. */
  textsAt (object: ts.ObjectLiteralExpression, mod: Module, key: string): string[] {
    const flat = (node: ts.Expression, where: Module, depth: number): string[] => {
      const at = inner(node, true)
      if (depth > 3) return []
      if (ts.isArrayLiteralExpression(at)) return at.elements.flatMap((element) => (ts.isSpreadElement(element) ? [] : flat(element, where, depth + 1)))
      const texts = this.texts(at, where)
      if (texts.length > 0) return texts
      return this.objects(at, where).flatMap((one) => one.object.properties.flatMap((member) => (ts.isPropertyAssignment(member) ? flat(member.initializer, one.mod, depth + 1) : [])))
    }
    return this.at(object, mod, key).flatMap(({ node, mod: where }) => flat(node, where, 0)).filter((text) => !text.includes(HOLE))
  }

  /** The objects of the key `key` of `object`. */
  objectsAt (object: ts.ObjectLiteralExpression, mod: Module, key: string): { object: ts.ObjectLiteralExpression, mod: Module }[] {
    return this.at(object, mod, key).flatMap((one) => this.objects(one.node, one.mod))
  }

  /** What `mod` exports as `name`, read as objects. */
  exported (mod: Module, name = 'default'): { object: ts.ObjectLiteralExpression, mod: Module }[] {
    this.#steps = 4000
    return this.#exports(mod, name, 0).flatMap((at) => this.#objects(at, 0, true)).map(({ object, env }) => ({ object, mod: env.mod }))
  }

  #spent (depth: number): boolean {
    this.#steps -= 1
    return depth > MAX_DEPTH || this.#steps < 0
  }

  #texts (at: At, depth: number): string[] {
    if (this.#spent(depth)) return []
    const { env } = at
    const node = inner(at.node, true)
    const read = (one: ts.Expression): string[] => this.#texts({ node: one, env }, depth + 1)
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isNumericLiteral(node)) return [node.text]
    if (ts.isTemplateExpression(node)) return few(ways([[node.head.text], ...node.templateSpans.flatMap((span) => [read(span.expression), [span.literal.text]])]).map((parts) => parts.join('')))
    if (ts.isConditionalExpression(node)) return few(sidesOf(node).flatMap(read))
    if (ts.isBinaryExpression(node)) {
      const kind = node.operatorToken.kind
      if (kind === ts.SyntaxKind.PlusToken) return few(ways([read(node.left), read(node.right)]).map((parts) => parts.join('')))
      if (kind === ts.SyntaxKind.BarBarToken || kind === ts.SyntaxKind.QuestionQuestionToken) return few([...read(node.left), ...read(node.right)])
      return kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.EqualsToken ? read(node.right) : []
    }
    if (ts.isIdentifier(node)) return this.#named(node, env, depth)
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) return this.#member(node, env, depth)
    if (ts.isNewExpression(node)) {
      if (!ts.isIdentifier(node.expression) || node.expression.text !== 'URL' || node.arguments?.[0] === undefined) return []
      const base = node.arguments[1]
      if (base === undefined) return read(node.arguments[0])
      const bases = ts.isPropertyAccessExpression(base) && ts.isMetaProperty(base.expression) ? [`${pathToFileURL(env.mod.dirname).href}/`] : read(base)
      return few(ways([read(node.arguments[0]), bases]).flatMap(([address = '', from = '']) => (URL.canParse(address, from) ? [new URL(address, from).href.replaceAll('%00', HOLE)] : [address])))
    }
    if (ts.isCallExpression(node)) return this.#called(node, env, depth)
    return []
  }

  #named (name: ts.Identifier, env: Env, depth: number): string[] {
    const { mod } = env
    const declaration = mod.scopes.declarationOf(name)
    if (declaration === undefined) {
      if (name.text === '__dirname') return [mod.dirname]
      if (name.text === '__filename') return [join(mod.dirname, 'main.js')]
      const known = this.program.globals.get(name.text)
      return known === undefined ? [] : [known]
    }
    const given = env.given.get(declaration)
    if (given !== undefined) return this.#texts(given, depth + 1)
    return few(this.#definitions(name, declaration, env, depth).flatMap((at) => this.#texts(at, depth + 1)))
  }

  /** The expressions a declared name stands for: what it starts as, what the file assigns it later, or what the module it is imported from exports. */
  #definitions (name: ts.Identifier, declaration: ts.Node, env: Env, depth: number): At[] {
    const { mod } = env
    if (ts.isImportSpecifier(declaration) || ts.isImportClause(declaration)) {
      const bound = boundModule(name, mod.scopes)
      const from = bound === undefined ? undefined : this.program.load(bound.specifier, mod.file)
      return from === undefined ? [] : this.#exports(from, bound?.member ?? 'default', depth + 1)
    }
    const given = env.given.get(declaration)
    if (given !== undefined) return [given]
    if (ts.isParameter(declaration)) return [...givenByCalls(declaration).map((node) => ({ node, env })), ...(declaration.initializer === undefined ? [] : [{ node: declaration.initializer, env }])]
    if (ts.isBindingElement(declaration)) {
      const key = declaration.propertyName === undefined ? (ts.isIdentifier(declaration.name) ? declaration.name.text : undefined) : keyOf(declaration.propertyName)
      const own = declaration.initializer === undefined ? [] : [{ node: declaration.initializer, env }]
      const owner = declaration.parent.parent
      const holders: At[] = ts.isVariableDeclaration(owner) ? (owner.initializer === undefined ? [] : [{ node: owner.initializer, env }])
        : ts.isParameter(owner) ? [env.given.get(owner)].filter((at) => at !== undefined).concat(env.given.has(owner) ? [] : givenByCalls(owner).map((node) => ({ node, env }))) : []
      return [...(key === undefined ? [] : holders.flatMap((at) => this.#memberOf(at, key, depth + 1))), ...own]
    }
    if (!ts.isVariableDeclaration(declaration)) return []
    const found: At[] = declaration.initializer === undefined ? [] : [{ node: declaration.initializer, env }]
    if ((declaration.parent.flags & ts.NodeFlags.Const) === 0) {
      for (const assigned of assignments(mod.tree, (left) => ts.isIdentifier(left) && left.text === name.text && mod.scopes.declarationOf(left) === declaration)) found.push({ node: assigned, env })
    }
    return found
  }

  /** What the member `key` of what `at` stands for is: of an object literal, of a module, of `this`. */
  #memberOf (at: At, key: string, depth: number): At[] {
    if (this.#spent(depth)) return []
    const node = inner(at.node, true)
    if (node.kind === ts.SyntaxKind.ThisKeyword) return fieldsOf(node, key).map((one) => ({ node: one, env: at.env }))
    const from = this.#moduleAt(node, at.env.mod)
    if (from !== undefined) {
      const named = this.#exports(from, key, depth + 1)
      if (named.length > 0) return named
    }
    // `config.output = {...}` after the object is written is what the key is in the end.
    const later = ts.isIdentifier(node) ? assignments(at.env.mod.tree, (left) => ts.isPropertyAccessExpression(left) && left.name.text === key && ts.isIdentifier(left.expression) && left.expression.text === node.text).map((one) => ({ node: one, env: at.env })) : []
    return later.concat(this.#objects({ node, env: at.env }, depth + 1, false).flatMap(({ object, env }) => object.properties.flatMap((member): At[] => {
      if (ts.isPropertyAssignment(member) && keyOf(member.name) === key) return [{ node: member.initializer, env }]
      if (ts.isShorthandPropertyAssignment(member) && member.name.text === key) return [{ node: member.name, env }]
      if (ts.isGetAccessorDeclaration(member) && keyOf(member.name) === key) return returnsOf(member).map((one) => ({ node: one, env }))
      return ts.isSpreadAssignment(member) ? this.#memberOf({ node: member.expression, env }, key, depth + 1) : []
    })))
  }

  /** The module of the project a name or a `require` stands for as a whole. */
  #moduleAt (node: ts.Expression, mod: Module): Module | undefined {
    const required = requiredBy(node)
    if (required !== undefined) return this.program.load(required, mod.file)
    if (!ts.isIdentifier(node)) return undefined
    const bound = boundModule(node, mod.scopes)
    return bound === undefined || bound.member !== undefined ? undefined : this.program.load(bound.specifier, mod.file)
  }

  #member (node: ts.PropertyAccessExpression | ts.ElementAccessExpression, env: Env, depth: number): string[] {
    const owner = inner(node.expression, true)
    const key = ts.isPropertyAccessExpression(node) ? node.name.text : ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined
    if (key === undefined) return []
    if (ts.isMetaProperty(owner)) return key === 'dirname' ? [env.mod.dirname] : key === 'url' ? [pathToFileURL(join(env.mod.dirname, 'main.js')).href] : key === 'filename' ? [join(env.mod.dirname, 'main.js')] : []
    const found = this.#memberOf({ node: owner, env }, key, depth + 1)
    // A key main gives process.env itself, as the usual Vite template does with the app's folder.
    const environment = ts.isPropertyAccessExpression(owner) && owner.name.text === 'env' && ts.isIdentifier(owner.expression) && owner.expression.text === 'process'
    const set = environment ? assignments(env.mod.tree, (left) => (ts.isPropertyAccessExpression(left) && left.name.text === key && left.expression.getText().endsWith('process.env')) || (ts.isElementAccessExpression(left) && left.expression.getText().endsWith('process.env') && left.argumentExpression.getText().slice(1, -1) === key)) : []
    const texts = few([...found, ...set.map((one) => ({ node: one, env }))].flatMap((at) => this.#texts(at, depth + 1)))
    if (texts.length > 0) return texts
    return SAME.has(key) ? this.#texts({ node: owner, env }, depth + 1) : []
  }

  #called (node: ts.CallExpression, env: Env, depth: number): string[] {
    const callee = inner(node.expression, false)
    const read = (one: ts.Expression | undefined): string[] => (one === undefined ? [] : this.#texts({ node: one, env }, depth + 1))
    const name = ts.isIdentifier(callee) ? this.#nameOf(callee, env.mod) : ts.isPropertyAccessExpression(callee) ? callee.name.text : ''
    const args = node.arguments.filter((arg) => !ts.isSpreadElement(arg))
    const own = this.#functionsOf(callee, env, depth + 1)
    if (own.length > 0) {
      return few(own.flatMap(({ callable, env: where }) => {
        const given = new Map(where.given)
        callable.parameters.forEach((parameter, index) => {
          const arg = node.arguments[index]
          if (arg !== undefined && !ts.isSpreadElement(arg)) given.set(parameter, { node: arg, env })
        })
        return returnsOf(callable).flatMap((one) => this.#texts({ node: one, env: { mod: where.mod, given } }, depth + 1))
      }))
    }
    if ((name === 'join' || name === 'resolve') && args.length > 0 && !(ts.isPropertyAccessExpression(callee) && ts.isArrayLiteralExpression(inner(callee.expression, false)))) {
      return few(ways(node.arguments.flatMap((arg) => (ts.isSpreadElement(arg) ? this.#elements({ node: arg.expression, env }, depth + 1) : [read(arg)]))).map((parts) => (name === 'join' ? join(...parts) : resolve(this.program.root, ...parts))))
    }
    if (name === 'dirname') return few(read(args[0]).map((path) => dirname(path)))
    if (name === 'getAppPath') return [this.program.appPath ?? this.program.root]
    if (name === 'cwd' && args.length === 0) return [this.program.root]
    if (name === 'fileURLToPath') return few(read(args[0]).flatMap((address) => pathOfFile(address) ?? []))
    if (name === 'pathToFileURL') return few(read(args[0]).map((path) => `file://${resolve(this.program.root, path)}`))
    if (name === 'format' && args[0] !== undefined) {
      const parts = (key: string): string[] => this.#memberOf({ node: args[0] as ts.Expression, env }, key, depth + 1).flatMap((at) => this.#texts(at, depth + 1))
      const path = parts('pathname')
      if (path.length === 0) return read(args[0])
      const protocol = parts('protocol').map((text) => text.replace(/:?\/*$/, '')).at(0) ?? 'file'
      const host = parts('host').at(0) ?? ''
      return few(path.map((text) => (text.includes('://') ? text : `${protocol}://${host}${host !== '' && !text.startsWith('/') ? '/' : ''}${text}`)))
    }
    if (PASSES.has(name) && args.length > 0) return name === 'normalize' ? read(args[0]).map(normalize) : read(args[0])
    return ts.isPropertyAccessExpression(callee) && SAME.has(name) ? read(callee.expression) : []
  }

  /** The texts of each element of the list `at` stands for, as a call spreads it; one hole for a list that cannot be read. */
  #elements (at: At, depth: number): string[][] {
    const node = inner(at.node, true)
    if (ts.isArrayLiteralExpression(node)) return node.elements.map((element) => (ts.isSpreadElement(element) ? [HOLE] : this.#texts({ node: element, env: at.env }, depth + 1)))
    if (this.#spent(depth) || !ts.isIdentifier(node)) return [[HOLE]]
    const declaration = at.env.mod.scopes.declarationOf(node)
    const [first] = declaration === undefined ? [] : this.#definitions(node, declaration, at.env, depth + 1)
    return first === undefined ? [[HOLE]] : this.#elements(first, depth + 1)
  }

  /** The name a function goes by where it comes from: `join` for `import { join as j }`. */
  #nameOf (callee: ts.Identifier, mod: Module): string {
    return boundModule(callee, mod.scopes)?.member ?? callee.text
  }

  /** The functions of the project a callee may be. */
  #functionsOf (callee: ts.Expression, env: Env, depth: number): { callable: Callable, env: Env }[] {
    if (this.#spent(depth)) return []
    const node = inner(callee, false)
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return [{ callable: node, env }]
    if (ts.isIdentifier(node)) {
      const declaration = env.mod.scopes.declarationOf(node)
      if (declaration === undefined) return []
      if (ts.isFunctionDeclaration(declaration)) return [{ callable: declaration, env }]
      const bound = ts.isImportSpecifier(declaration) || ts.isImportClause(declaration) || ts.isBindingElement(declaration) ? boundModule(node, env.mod.scopes) : undefined
      const from = bound === undefined ? undefined : this.program.load(bound.specifier, env.mod.file)
      if (from !== undefined) return functionsNamed(from, bound?.member ?? 'default').map((callable) => ({ callable, env: { mod: from, given: new Map() } }))
      return this.#definitions(node, declaration, env, depth + 1).flatMap((at) => (at.node === node ? [] : this.#functionsOf(at.node, at.env, depth + 1)))
    }
    if (!ts.isPropertyAccessExpression(node)) return []
    const owner = inner(node.expression, false)
    if (owner.kind === ts.SyntaxKind.ThisKeyword) return methodsOf(owner, node.name.text).map((callable) => ({ callable, env }))
    const from = this.#moduleAt(owner, env.mod)
    if (from !== undefined) return functionsNamed(from, node.name.text).map((callable) => ({ callable, env: { mod: from, given: new Map() } }))
    return []
  }

  /** The expressions `mod` exports as `name`. */
  #exports (mod: Module, name: string, depth: number): At[] {
    if (this.#spent(depth)) return []
    const env: Env = { mod, given: new Map() }
    const found: At[] = []
    for (const statement of mod.tree.statements) {
      if (ts.isExportAssignment(statement)) {
        if (name === 'default') found.push({ node: statement.expression, env })
        else found.push(...this.#memberOf({ node: statement.expression, env }, name, depth + 1))
      } else if (ts.isVariableStatement(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
        for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer !== undefined) found.push({ node: declaration.initializer, env })
      } else if (ts.isExportDeclaration(statement)) {
        const from = statement.moduleSpecifier !== undefined && ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : undefined
        const next = from === undefined ? undefined : this.program.load(from, mod.file)
        if (statement.exportClause === undefined) {
          if (next !== undefined) found.push(...this.#exports(next, name, depth + 1))
          continue
        }
        if (!ts.isNamedExports(statement.exportClause)) continue
        for (const element of statement.exportClause.elements) {
          if (element.name.text !== name) continue
          const local = element.propertyName ?? element.name
          if (next !== undefined) found.push(...this.#exports(next, local.text, depth + 1))
          else if (from === undefined) found.push(...topLevel(mod.tree, local.text).map((node) => ({ node, env })))
        }
      } else if (ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) && statement.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        const left = statement.expression.left.getText()
        if (left === 'module.exports') found.push(...(name === 'default' ? [{ node: statement.expression.right, env }] : this.#memberOf({ node: statement.expression.right, env }, name, depth + 1)))
        else if (left === `exports.${name}` || left === `module.exports.${name}`) found.push({ node: statement.expression.right, env })
      }
    }
    return found
  }

  #objects (at: At, depth: number, deep: boolean): { object: ts.ObjectLiteralExpression, env: Env }[] {
    if (this.#spent(depth)) return []
    const { env } = at
    const node = inner(at.node, true)
    const read = (one: ts.Expression): { object: ts.ObjectLiteralExpression, env: Env }[] => this.#objects({ node: one, env }, depth + 1, deep)
    if (ts.isObjectLiteralExpression(node)) return [{ object: node, env }]
    if (ts.isArrayLiteralExpression(node)) return deep ? node.elements.flatMap((element) => read(ts.isSpreadElement(element) ? element.expression : element)) : []
    if (ts.isConditionalExpression(node)) return sidesOf(node).flatMap(read)
    if (ts.isBinaryExpression(node)) return [...read(node.left), ...read(node.right)]
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return returnsOf(node).flatMap(read)
    if (ts.isCallExpression(node)) {
      const own = this.#functionsOf(node.expression, env, depth + 1)
      if (own.length > 0) return own.flatMap(({ callable, env: where }) => returnsOf(callable).flatMap((one) => this.#objects({ node: one, env: where }, depth + 1, deep)))
      const required = this.#moduleAt(node, env.mod)
      return required === undefined ? node.arguments.flatMap(read) : this.#exports(required, 'default', depth + 1).flatMap((one) => this.#objects(one, depth + 1, deep))
    }
    if (ts.isPropertyAccessExpression(node)) return this.#memberOf({ node: node.expression, env }, node.name.text, depth + 1).flatMap((one) => this.#objects(one, depth + 1, deep))
    if (!ts.isIdentifier(node)) return []
    const declaration = env.mod.scopes.declarationOf(node)
    if (declaration === undefined) return []
    if (ts.isFunctionDeclaration(declaration)) return returnsOf(declaration).flatMap(read)
    return this.#definitions(node, declaration, env, depth + 1).flatMap((one) => (one.node === node ? [] : this.#objects(one, depth + 1, deep)))
  }
}

/** The path of a `file:` address, with its holes kept; the text itself when it is no address. */
export function pathOfFile (address: string): string | undefined {
  if (!/^file:/i.test(address)) return address.includes('://') ? undefined : address
  const bare = address.replace(/^file:(?:\/\/)?/i, '').replace(/[?#].*$/s, '')
  if (bare.startsWith(HOLE) || !bare.startsWith('/')) return bare
  try {
    return fileURLToPath(`file://${bare.replaceAll(HOLE, '%01')}`).replaceAll('\u0001', HOLE)
  } catch {
    return bare
  }
}

interface Index { assigned: ts.BinaryExpression[], calls: Map<string, ts.CallExpression[]> }
const indexes = new WeakMap<ts.SourceFile, Index>()

/** The assignments of `tree` and its calls by the name they call, walked once for each file. */
function indexOf (tree: ts.SourceFile): Index {
  const known = indexes.get(tree)
  if (known !== undefined) return known
  const made: Index = { assigned: [], calls: new Map() }
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) made.assigned.push(node)
    if (ts.isCallExpression(node)) {
      const name = ts.isIdentifier(node.expression) ? node.expression.text : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : undefined
      if (name !== undefined) made.calls.set(name, [...made.calls.get(name) ?? [], node])
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  indexes.set(tree, made)
  return made
}

/** The right side of each assignment of `tree` whose left side is what `holds` for. */
const assignments = (tree: ts.SourceFile, holds: (left: ts.Expression) => boolean): ts.Expression[] => indexOf(tree).assigned.filter((node) => holds(node.left)).map((node) => node.right)

/** What the calls of its own file give a parameter, where no call is being read. */
function givenByCalls (parameter: ts.ParameterDeclaration): ts.Expression[] {
  const callable = parameter.parent
  const index = callable.parameters.indexOf(parameter)
  const name = callable.name !== undefined && ts.isIdentifier(callable.name) ? callable.name.text
    : ts.isVariableDeclaration(callable.parent) && ts.isIdentifier(callable.parent.name) ? callable.parent.name.text : undefined
  if (name === undefined || index === -1) return []
  return (indexOf(parameter.getSourceFile()).calls.get(name) ?? []).flatMap((call) => {
    const arg = call.arguments[index]
    return arg === undefined || ts.isSpreadElement(arg) ? [] : [arg]
  }).slice(0, MAX_TEXTS)
}

/** The expressions a function returns. */
function returnsOf (callable: Callable): ts.Expression[] {
  if (callable.body === undefined) return []
  if (!ts.isBlock(callable.body)) return [callable.body]
  const found: ts.Expression[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isReturnStatement(node) && node.expression !== undefined) found.push(node.expression)
    else if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit)
  }
  ts.forEachChild(callable.body, visit)
  return found
}

function classAround (node: ts.Node): ts.ClassLikeDeclaration | undefined {
  for (let at = node.parent as ts.Node | undefined; at !== undefined; at = at.parent) if (ts.isClassLike(at)) return at
  return undefined
}

/** What the class around `self` gives its field `key`: where it is declared, and each `this.key = ...`. */
function fieldsOf (self: ts.Node, key: string): ts.Expression[] {
  const owner = classAround(self)
  if (owner === undefined) return []
  const found = owner.members.flatMap((member) => {
    if (member.name === undefined || keyOf(member.name as ts.PropertyName) !== key) return []
    if (ts.isPropertyDeclaration(member)) return member.initializer === undefined ? [] : [member.initializer]
    return ts.isGetAccessorDeclaration(member) ? returnsOf(member) : []
  })
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && node.left.expression.kind === ts.SyntaxKind.ThisKeyword && node.left.name.text === key) found.push(node.right)
    ts.forEachChild(node, visit)
  }
  visit(owner)
  return found
}

const methodsOf = (self: ts.Node, name: string): Callable[] =>
  [...classAround(self)?.members ?? []].filter(ts.isMethodDeclaration).filter((member) => keyOf(member.name) === name)

/** What the names of a file's own scope are given. */
const topLevel = (tree: ts.SourceFile, name: string): ts.Expression[] => tree.statements.flatMap((statement) => (ts.isVariableStatement(statement) ? statement.declarationList.declarations : []))
  .flatMap((declaration) => (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer !== undefined ? [declaration.initializer] : []))

/** The functions a module exports as `name`; a function of that name it declares is taken for it. */
function functionsNamed (mod: Module, name: string): Callable[] {
  const found: Callable[] = []
  const take = (node: ts.Expression): void => {
    const at = inner(node, false)
    if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) found.push(at)
    else if (ts.isObjectLiteralExpression(at)) for (const member of at.properties) if (ts.isMethodDeclaration(member) && keyOf(member.name) === name) found.push(member)
  }
  for (const statement of mod.tree.statements) {
    if (ts.isFunctionDeclaration(statement) && (statement.name?.text === name || (name === 'default' && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)))) found.push(statement)
    else if (ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) && [`exports.${name}`, `module.exports.${name}`, 'module.exports'].includes(statement.expression.left.getText())) take(statement.expression.right)
  }
  // `let resolveHtmlPath; if (dev) resolveHtmlPath = (name) => ...` is assigned inside a condition.
  if (found.length === 0) for (const node of [...topLevel(mod.tree, name), ...assignments(mod.tree, (left) => ts.isIdentifier(left) && left.text === name)]) take(node)
  return found
}
