// Which declaration a name in a file stands for, read from the parser's tree alone: the nearest block, function, loop or
// catch clause that declares it, as JavaScript's scopes nest, with a `var` belonging to its whole function as well. A name
// no scope of the file declares is a global, and has none.
import ts from 'typescript'

export interface Scopes {
  /** The node that declares the name `name` is: a variable, a binding element, a parameter, an import, a function or a class. */
  declarationOf: (name: ts.Identifier) => ts.Node | undefined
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
  ts.forEachChild(node, (child) => {
    if (ts.isFunctionLike(child) || ts.isClassLike(child)) return
    if (ts.isVariableDeclarationList(child) && (child.flags & ts.NodeFlags.BlockScoped) === 0) declareList(child, names)
    hoist(child, names)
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

/** The scopes of one parsed file, each read once, when a name inside it is first looked up. */
export function scopesOf (): Scopes {
  const read = new Map<ts.Node, Map<string, ts.Node>>()
  return {
    declarationOf (name) {
      for (let at: ts.Node | undefined = name.parent; at !== undefined; at = at.parent) {
        if (!isScope(at)) continue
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
  }
}
