// The declarations of the synced contracts, looked up by name: the interfaces, the type aliases and the constants a
// generator follows a type through. A name declared twice stops the sync when it is looked up, because the generator
// could not tell which one a member means.
import ts from 'typescript'
import type { SourceText } from './compat-contracts.ts'
import { fail, parseSource } from './ts-source.ts'

export interface Declared<T extends ts.Node> {
  node: T
  file: string
  source: ts.SourceFile
}

export interface ContractIndex {
  interfaces: ReadonlyMap<string, Declared<ts.InterfaceDeclaration>[]>
  aliases: ReadonlyMap<string, Declared<ts.TypeAliasDeclaration>[]>
  constants: ReadonlyMap<string, Declared<ts.Expression>[]>
}

function add<T extends ts.Node> (map: Map<string, Declared<T>[]>, name: string, declared: Declared<T>): void {
  map.set(name, [...(map.get(name) ?? []), declared])
}

export function indexContracts (files: readonly SourceText[]): ContractIndex {
  const interfaces = new Map<string, Declared<ts.InterfaceDeclaration>[]>()
  const aliases = new Map<string, Declared<ts.TypeAliasDeclaration>[]>()
  const constants = new Map<string, Declared<ts.Expression>[]>()
  for (const { path, text } of files) {
    const source = parseSource(text, path)
    for (const statement of source.statements) {
      if (ts.isInterfaceDeclaration(statement)) add(interfaces, statement.name.text, { node: statement, file: path, source })
      else if (ts.isTypeAliasDeclaration(statement)) add(aliases, statement.name.text, { node: statement, file: path, source })
      else if (ts.isVariableStatement(statement) && (statement.declarationList.flags & ts.NodeFlags.Const) !== 0) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.initializer !== undefined) add(constants, declaration.name.text, { node: declaration.initializer, file: path, source })
        }
      }
    }
  }
  return { interfaces, aliases, constants }
}

/** The one declaration of `name` in `map`, none when there is none, and a stop when there are two. */
export function declaredOnce<T extends ts.Node> (map: ReadonlyMap<string, Declared<T>[]>, name: string, what: string): Declared<T> | undefined {
  const found = map.get(name) ?? []
  const [first, second] = found
  if (first !== undefined && second !== undefined) return fail(second.file, `${what} ${name} is declared in more than one contracts file (also ${first.file})`)
  return first
}

/** A type through parentheses, `readonly` and `[]`: what it is a list of, and whether it is one. */
export function withoutList (type: ts.TypeNode): { type: ts.TypeNode, list: boolean } {
  let current = type
  let list = false
  for (;;) {
    if (ts.isParenthesizedTypeNode(current)) current = current.type
    else if (ts.isTypeOperatorNode(current) && current.operator === ts.SyntaxKind.ReadonlyKeyword) current = current.type
    else if (ts.isArrayTypeNode(current)) {
      current = current.elementType
      list = true
    } else if (ts.isTypeReferenceNode(current) && ts.isIdentifier(current.typeName) && (current.typeName.text === 'ReadonlyArray' || current.typeName.text === 'Array') && current.typeArguments?.length === 1) {
      current = current.typeArguments[0] as ts.TypeNode
      list = true
    } else return { type: current, list }
  }
}

/** The name an identifier type reference names, when it names one and takes no type arguments. */
export function plainReference (type: ts.TypeNode): string | undefined {
  return ts.isTypeReferenceNode(type) && type.typeArguments === undefined && ts.isIdentifier(type.typeName) ? type.typeName.text : undefined
}
