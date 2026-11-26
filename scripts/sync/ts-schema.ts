// A JSON Schema for a type of the synced contracts, read from the syntax tree and never by importing the files. It reads
// the constructs the contracts' manifest types are written with (keywords, literals, unions, lists, interfaces that extend
// one another, aliases, `Record<string, T>` and `typeof LIST[number]`) and stops the sync, naming the file and the
// construct, at any other, so a type the generator cannot express is never written as "anything goes".
// An interface met on the way to `capabilities` is closed to the keys its level accepts; every other object is open, as the
// browser's reader is open at the root and skips what it does not know in a declaration.
import ts from 'typescript'
import type { CapabilityLevel } from './compat-capabilities.ts'
import { declaredOnce } from './contract-types.ts'
import type { ContractIndex, Declared } from './contract-types.ts'
import { fail, literalOf, nameOf, normalized } from './ts-source.ts'

export type Schema = { [key: string]: unknown }

export interface SchemaBuilder {
  index: ContractIndex
  /** The schemas of the interfaces outside `capabilities`, by name. */
  defs: Record<string, Schema>
  /** The interfaces being written now, so a type that contains itself is a reference and not a loop. */
  active: Set<string>
}

/** What an object is held to: the keys it may carry and whether any other is refused, and the levels under its members. */
export interface Scope {
  only?: readonly string[]
  closed?: true
  below?: Readonly<Record<string, CapabilityLevel>>
}

const MAX_ALIAS_DEPTH = 16

interface Member {
  name: string
  /** Absent for a key a list accepts that the contracts do not declare: the schema then lets any value through. */
  type: ts.TypeNode | undefined
  optional: boolean
  file: string
}

function collectMembers (declared: Declared<ts.InterfaceDeclaration>, builder: SchemaBuilder, seen: readonly string[]): Member[] {
  const name = declared.node.name.text
  if (seen.includes(name)) return fail(declared.file, `interface ${name} extends itself`)
  const inherited = (declared.node.heritageClauses ?? []).flatMap((clause) => clause.types.flatMap((base) => {
    const baseName = ts.isIdentifier(base.expression) && base.typeArguments === undefined ? base.expression.text : undefined
    const found = baseName === undefined ? undefined : declaredOnce(builder.index.interfaces, baseName, 'interface')
    if (found === undefined) return fail(declared.file, `interface ${name} extends ${normalized(base, declared.source)}, which is no interface of the contracts`)
    return collectMembers(found, builder, [...seen, name])
  }))
  const own = declared.node.members.map((member): Member => {
    const memberName = ts.isPropertySignature(member) ? nameOf(member.name) : undefined
    if (!ts.isPropertySignature(member) || memberName === undefined || member.type === undefined) {
      return fail(declared.file, `interface ${name} has a member that is not a typed property (${normalized(member, declared.source)})`)
    }
    return { name: memberName, type: member.type, optional: member.questionToken !== undefined, file: declared.file }
  })
  const names = new Set(own.map((member) => member.name))
  return [...inherited.filter((member) => !names.has(member.name)), ...own]
}

function objectSchema (members: readonly Member[], builder: SchemaBuilder, scope: Scope): Schema {
  const wanted = scope.only === undefined ? members : scope.only.map((key): Member => members.find((member) => member.name === key) ?? { name: key, type: undefined, optional: true, file: '' })
  const properties: Record<string, Schema> = {}
  for (const member of wanted) properties[member.name] = member.type === undefined ? {} : schemaOf(member.type, member.file, builder, scope.below?.[member.name])
  const required = wanted.filter((member) => !member.optional).map((member) => member.name)
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}), ...(scope.closed === true ? { additionalProperties: false } : {}) }
}

/** The schema of the interface `declared`: written once under `$defs` when it lies outside `capabilities`, and in place when it lies inside. */
function interfaceSchema (declared: Declared<ts.InterfaceDeclaration>, builder: SchemaBuilder, level: CapabilityLevel | undefined): Schema {
  const name = declared.node.name.text
  if (level !== undefined) return objectSchema(collectMembers(declared, builder, []), builder, { only: level.keys, closed: true, ...(level.below === undefined ? {} : { below: level.below }) })
  if (builder.defs[name] === undefined && !builder.active.has(name)) {
    builder.active.add(name)
    builder.defs[name] = objectSchema(collectMembers(declared, builder, []), builder, {})
    builder.active.delete(name)
  }
  return { $ref: `#/$defs/${name}` }
}

function literalSchema (type: ts.LiteralTypeNode, file: string): Schema {
  const literal = type.literal
  if (ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal)) return { const: literal.text }
  if (ts.isNumericLiteral(literal)) return { const: Number(literal.text) }
  if (literal.kind === ts.SyntaxKind.TrueKeyword) return { const: true }
  if (literal.kind === ts.SyntaxKind.FalseKeyword) return { const: false }
  return fail(file, `the literal type ${normalized(type, type.getSourceFile())} is not one the schema reads`)
}

function unionSchema (type: ts.UnionTypeNode, file: string, builder: SchemaBuilder, level: CapabilityLevel | undefined): Schema {
  const members = type.types.filter((member) => member.kind !== ts.SyntaxKind.UndefinedKeyword)
  const schemas = members.map((member) => schemaOf(member, file, builder, level))
  if (schemas.length === 1) return schemas[0] as Schema
  if (schemas.every((schema) => typeof schema['const'] === 'string')) return { type: 'string', enum: schemas.map((schema) => schema['const']) }
  return { anyOf: schemas }
}

/** `typeof NAME[number]`: the strings of the constant list NAME. */
function listMembersSchema (type: ts.IndexedAccessTypeNode, file: string, builder: SchemaBuilder): Schema {
  const query = type.objectType
  const name = ts.isTypeQueryNode(query) && ts.isIdentifier(query.exprName) ? query.exprName.text : undefined
  const isNumberIndex = type.indexType.kind === ts.SyntaxKind.NumberKeyword
  const constant = name === undefined || !isNumberIndex ? undefined : declaredOnce(builder.index.constants, name, 'constant')
  if (name === undefined || constant === undefined) return fail(file, `the type ${normalized(type, type.getSourceFile())} is not \`typeof LIST[number]\` of a constant of the contracts`)
  const values = literalOf(constant.node, constant.file, name)
  if (!Array.isArray(values) || !values.every((value) => typeof value === 'string')) return fail(constant.file, `${name} is not an array of string literals`)
  return { type: 'string', enum: values }
}

function referenceSchema (type: ts.TypeReferenceNode, file: string, builder: SchemaBuilder, level: CapabilityLevel | undefined, depth: number): Schema {
  const written = normalized(type, type.getSourceFile())
  const name = ts.isIdentifier(type.typeName) ? type.typeName.text : undefined
  const args = type.typeArguments
  if ((name === 'Array' || name === 'ReadonlyArray') && args?.length === 1) return { type: 'array', items: schemaOf(args[0] as ts.TypeNode, file, builder, level) }
  if (name === 'Record' && args?.length === 2 && (args[0] as ts.TypeNode).kind === ts.SyntaxKind.StringKeyword) return { type: 'object', additionalProperties: schemaOf(args[1] as ts.TypeNode, file, builder, undefined) }
  if (name === undefined || args !== undefined) return fail(file, `the type ${written} is not one the schema reads`)
  const declared = declaredOnce(builder.index.interfaces, name, 'interface')
  if (declared !== undefined) return interfaceSchema(declared, builder, level)
  const alias = declaredOnce(builder.index.aliases, name, 'type')
  if (alias === undefined) return fail(file, `the type ${written} names nothing the contracts declare`)
  if (depth > MAX_ALIAS_DEPTH) return fail(alias.file, `the type ${name} refers to itself`)
  return schemaOf(alias.node.type, alias.file, builder, level, depth + 1)
}

/** The schema of `type`, written in `file`; `level` is what `capabilities` accepts where the type lies, when it lies there. */
export function schemaOf (type: ts.TypeNode, file: string, builder: SchemaBuilder, level?: CapabilityLevel, depth = 0): Schema {
  if (ts.isParenthesizedTypeNode(type)) return schemaOf(type.type, file, builder, level, depth)
  if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.ReadonlyKeyword) return schemaOf(type.type, file, builder, level, depth)
  if (ts.isArrayTypeNode(type)) return { type: 'array', items: schemaOf(type.elementType, file, builder, level, depth) }
  if (type.kind === ts.SyntaxKind.StringKeyword || ts.isTemplateLiteralTypeNode(type)) return { type: 'string' }
  if (type.kind === ts.SyntaxKind.NumberKeyword) return { type: 'number' }
  if (type.kind === ts.SyntaxKind.BooleanKeyword) return { type: 'boolean' }
  if (type.kind === ts.SyntaxKind.UnknownKeyword) return {}
  if (ts.isLiteralTypeNode(type)) return literalSchema(type, file)
  if (ts.isUnionTypeNode(type)) return unionSchema(type, file, builder, level)
  if (ts.isIndexedAccessTypeNode(type)) return listMembersSchema(type, file, builder)
  if (ts.isTypeReferenceNode(type)) return referenceSchema(type, file, builder, level, depth)
  if (ts.isTypeLiteralNode(type)) {
    const members = type.members.map((member): Member => {
      const name = ts.isPropertySignature(member) ? nameOf(member.name) : undefined
      if (!ts.isPropertySignature(member) || name === undefined || member.type === undefined) return fail(file, `an inline object type has a member that is not a typed property (${normalized(member, type.getSourceFile())})`)
      return { name, type: member.type, optional: member.questionToken !== undefined, file }
    })
    return objectSchema(members, builder, level === undefined ? {} : { only: level.keys, closed: true, ...(level.below === undefined ? {} : { below: level.below }) })
  }
  return fail(file, `the type ${normalized(type, type.getSourceFile())} is not one the schema reads`)
}

/** The schema of the members of `declared`, with `scope` for what each is held to. */
export function membersSchema (declared: Declared<ts.InterfaceDeclaration>, builder: SchemaBuilder, scope: Scope): Schema {
  return objectSchema(collectMembers(declared, builder, []), builder, scope)
}

