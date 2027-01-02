// Which declaration a name in a file stands for, read from the parser's tree alone: the nearest block, function, loop or
// catch clause that declares it, as JavaScript's scopes nest, with a `var` belonging to its whole function as well. A name
// no scope of the file declares is a global, and has none. And which declarations the file's code gives another value later:
// in a component, whose template may bind a name (`v-model`, `bind:value`) where its code shows no assignment, every one.
import ts from 'typescript'
import { walk, walkBelow } from './walk.ts'

export interface Scopes {
  /** The node that declares the name `name` is: a variable, a binding element, a parameter, an import, a function or a class. */
  declarationOf: (name: ts.Identifier) => ts.Node | undefined
  /**
   * Whether code of the file gives the name `declaration` declares another value than its declaration does: an assignment,
   * `++` or `--`, a destructuring or a `for` loop that assigns it, or a second declaration of the same `var` or function.
   */
  assignedAgain: (declaration: ts.Node) => boolean
}

const isAssignment = (kind: ts.SyntaxKind): boolean => kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment

/** The names the left side of an assignment writes: a name, or each name of a destructuring written as an array or an object. */
function targets (node: ts.Expression, found: ts.Identifier[]): void {
  let at = node
  while (ts.isParenthesizedExpression(at)) at = at.expression
  if (ts.isIdentifier(at)) found.push(at)
  else if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.EqualsToken) targets(at.left, found)
  else if (ts.isSpreadElement(at)) targets(at.expression, found)
  else if (ts.isArrayLiteralExpression(at)) for (const element of at.elements) targets(element, found)
  else if (ts.isObjectLiteralExpression(at)) {
    for (const property of at.properties) {
      if (ts.isShorthandPropertyAssignment(property)) found.push(property.name)
      else if (ts.isPropertyAssignment(property)) targets(property.initializer, found)
      else if (ts.isSpreadAssignment(property)) targets(property.expression, found)
    }
  }
}

/** Each name the code of `file` writes after its declaration, and each declaration a later one of the same name redeclares. */
function writtenIn (file: ts.SourceFile, declarationOf: Scopes['declarationOf']): Set<ts.Node> {
  const names: ts.Identifier[] = []
  const declared = new Set<ts.Node>()
  walk(file, (node) => {
    if (ts.isBinaryExpression(node) && isAssignment(node.operatorToken.kind)) targets(node.left, names)
    else if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)) targets(node.operand, names)
    else if ((ts.isForInStatement(node) || ts.isForOfStatement(node)) && !ts.isVariableDeclarationList(node.initializer)) targets(node.initializer, names)
    else if ((ts.isVariableDeclaration(node) && node.initializer !== undefined) || ts.isFunctionDeclaration(node)) {
      const name = node.name
      const first = name !== undefined && ts.isIdentifier(name) ? declarationOf(name) : undefined
      if (first !== undefined && first !== node) declared.add(first)
    }
  })
  for (const name of names) {
    const declaration = declarationOf(name)
    if (declaration !== undefined) declared.add(declaration)
  }
  return declared
}

const isScope = (node: ts.Node): boolean =>
  ts.isSourceFile(node) || ts.isBlock(node) || ts.isModuleBlock(node) || ts.isCaseBlock(node) || ts.isFunctionLike(node) ||
  ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node) || ts.isCatchClause(node) || ts.isClassExpression(node)

/** Each name a binding declares, to the node that declares it: the owner itself for a plain name, the element for one taken apart. */
function bind (name: ts.BindingName, owner: ts.Node, names: Map<string, ts.Node>): void {
  if (ts.isIdentifier(name)) {
    if (!names.has(name.text)) names.set(name.text, owner)
    return
  }
  for (const element of name.elements) if (ts.isBindingElement(element)) bind(element.name, element, names)
}

function declareList (list: ts.VariableDeclarationList, names: Map<string, ts.Node>): void {
  for (const declaration of list.declarations) bind(declaration.name, declaration, names)
}

function declareStatement (statement: ts.Statement, names: Map<string, ts.Node>): void {
  if (ts.isVariableStatement(statement)) {
    declareList(statement.declarationList, names)
  } else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name !== undefined) {
    if (!names.has(statement.name.text)) names.set(statement.name.text, statement)
  } else if (ts.isImportDeclaration(statement)) {
    const clause = statement.importClause
    if (clause?.name !== undefined) bind(clause.name, clause, names)
    const named = clause?.namedBindings
    if (named !== undefined && ts.isNamespaceImport(named)) bind(named.name, named, names)
    else if (named !== undefined) for (const element of named.elements) bind(element.name, element, names)
  } else if (ts.isImportEqualsDeclaration(statement)) {
    bind(statement.name, statement, names)
  }
}

/** The `var`s of a function's body declared in blocks inside it, which belong to the whole function. */
function hoist (node: ts.Node, names: Map<string, ts.Node>): void {
  walkBelow(node, (child) => {
    if (ts.isFunctionLike(child) || ts.isClassLike(child)) return 'skip'
    if (ts.isVariableDeclarationList(child) && (child.flags & ts.NodeFlags.BlockScoped) === 0) declareList(child, names)
    return undefined
  })
}

function namesIn (scope: ts.Node): Map<string, ts.Node> {
  const names = new Map<string, ts.Node>()
  if (ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)) {
    for (const statement of scope.statements) declareStatement(statement, names)
    if (ts.isSourceFile(scope) || ts.isFunctionLike(scope.parent)) hoist(scope, names)
  } else if (ts.isCaseBlock(scope)) {
    for (const clause of scope.clauses) for (const statement of clause.statements) declareStatement(statement, names)
  } else if (ts.isFunctionLike(scope)) {
    for (const parameter of scope.parameters) bind(parameter.name, parameter, names)
    if ((ts.isFunctionExpression(scope)) && scope.name !== undefined) bind(scope.name, scope, names)
  } else if ((ts.isForStatement(scope) || ts.isForInStatement(scope) || ts.isForOfStatement(scope)) && scope.initializer !== undefined && ts.isVariableDeclarationList(scope.initializer)) {
    declareList(scope.initializer, names)
  } else if (ts.isCatchClause(scope) && scope.variableDeclaration !== undefined) {
    bind(scope.variableDeclaration.name, scope.variableDeclaration, names)
  } else if (ts.isClassExpression(scope) && scope.name !== undefined) {
    bind(scope.name, scope, names)
  }
  return names
}

/**
 * The scopes of one parsed file, each read once, when a name inside it is first looked up. `boundElsewhere`: what is not the
 * file's code may assign its names, as a component's template binds them, so every declaration counts as assigned again.
 */
export function scopesOf (how: { boundElsewhere?: boolean } = {}): Scopes {
  const read = new Map<ts.Node, Map<string, ts.Node>>()
  /** The nearest scope above each node asked about and above each node between them, so that a long chain is climbed once. */
  const above = new Map<ts.Node, ts.Node | undefined>()
  const scopeAbove = (node: ts.Node): ts.Node | undefined => {
    const passed: ts.Node[] = []
    let found: ts.Node | undefined
    for (let at = node; ; at = at.parent) {
      if (above.has(at)) {
        found = above.get(at)
        break
      }
      passed.push(at)
      const parent = at.parent as ts.Node | undefined
      if (parent === undefined || isScope(parent)) {
        found = parent
        break
      }
    }
    for (const one of passed) above.set(one, found)
    return found
  }
  const declarationOf = (name: ts.Identifier): ts.Node | undefined => {
    for (let at = scopeAbove(name); at !== undefined; at = scopeAbove(at)) {
      let names = read.get(at)
      if (names === undefined) {
        names = namesIn(at)
        read.set(at, names)
      }
      const found = names.get(name.text)
      if (found !== undefined) return found
    }
    return undefined
  }
  /** What `writtenIn` gives, by file: read once, when a file's first declaration is asked about. */
  const written = new Map<ts.SourceFile, Set<ts.Node>>()
  return {
    declarationOf,
    assignedAgain (declaration) {
      if (how.boundElsewhere === true) return true
      const file = declaration.getSourceFile()
      let found = written.get(file)
      if (found === undefined) {
        found = writtenIn(file, declarationOf)
        written.set(file, found)
      }
      return found.has(declaration)
    }
  }
}
