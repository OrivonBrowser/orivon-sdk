// What the compatibility table reads from the synced contracts: the constants
// that bound a declaration, and the shape of each integration type as its
// interface states it. Read from the syntax tree, never by importing the files.
import ts from 'typescript'
import { constInitializer, fail, nameOf, normalized, numberRecord, parseSource, stringList } from './ts-source.ts'

export interface SourceText {
  path: string
  text: string
}

export interface ShapeProperty {
  name: string
  required: boolean
  /** The string literals the property's type is a union of, looking through an array and an alias; absent for any other type. */
  values?: string[]
}

export interface IntegrationShape {
  /** The properties every integration has: `IntegrationBase`'s own. */
  base: ShapeProperty[]
  /** Each type's own properties, by its `type` literal, in the order of `INTEGRATION_TYPES`. */
  types: Record<string, ShapeProperty[]>
}

export interface ManifestShape {
  /** The members of `Manifest`, the root of `/.well-known/orivon.json`, in the order the interface declares them. */
  root: ShapeProperty[]
}

export interface ContractConstants {
  integrationTypes: string[]
  limits: { integration: Record<string, number>, use: Record<string, number>, package?: Record<string, number> }
}

const SHAPE_FILES = ['integrations.ts', 'integration-protocols.ts']
const MANIFEST_FILE = 'manifest.ts'
const PROTOCOL_FILE = 'integration-protocols.ts'
const MAX_ALIAS_DEPTH = 8

function basename (path: string): string {
  return path.split('/').pop() ?? path
}

function findConstant (files: readonly SourceText[], name: string): { initializer: ts.Expression, path: string } | undefined {
  const found = files.flatMap((file) => {
    const initializer = constInitializer(parseSource(file.text, file.path), name)
    return initializer === undefined ? [] : [{ initializer, path: file.path }]
  })
  if (found.length > 1) return fail(found[1]?.path ?? name, `${name} is declared in more than one contracts file (also ${found[0]?.path ?? ''})`)
  return found[0]
}

/** `INTEGRATION_TYPES`, `INTEGRATION_LIMITS`, `USE_LIMITS` and, when the contracts have it, `PACKAGE_LIMITS`. */
export function readContractConstants (files: readonly SourceText[]): ContractConstants {
  const need = (name: string): { initializer: ts.Expression, path: string } => findConstant(files, name) ?? fail('packages/contracts/src', `no contracts file declares \`const ${name}\``)
  const types = need('INTEGRATION_TYPES')
  const integration = need('INTEGRATION_LIMITS')
  const use = need('USE_LIMITS')
  const packages = findConstant(files, 'PACKAGE_LIMITS')
  return {
    integrationTypes: stringList(types.initializer, types.path, 'INTEGRATION_TYPES'),
    limits: {
      integration: numberRecord(integration.initializer, integration.path, 'INTEGRATION_LIMITS'),
      use: numberRecord(use.initializer, use.path, 'USE_LIMITS'),
      ...(packages === undefined ? {} : { package: numberRecord(packages.initializer, packages.path, 'PACKAGE_LIMITS') })
    }
  }
}

function aliasesOf (sources: readonly ts.SourceFile[]): Map<string, ts.TypeNode> {
  const aliases = new Map<string, ts.TypeNode>()
  for (const source of sources) for (const statement of source.statements) if (ts.isTypeAliasDeclaration(statement)) aliases.set(statement.name.text, statement.type)
  return aliases
}

/** The string literals a type is a union of, through parentheses, `readonly`, `[]` and the aliases of every contracts file. */
function literalUnion (type: ts.TypeNode, aliases: ReadonlyMap<string, ts.TypeNode>, depth: number): string[] | undefined {
  if (depth > MAX_ALIAS_DEPTH) return undefined
  if (ts.isParenthesizedTypeNode(type)) return literalUnion(type.type, aliases, depth)
  if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.ReadonlyKeyword) return literalUnion(type.type, aliases, depth)
  if (ts.isArrayTypeNode(type)) return literalUnion(type.elementType, aliases, depth)
  if (ts.isLiteralTypeNode(type)) return ts.isStringLiteral(type.literal) ? [type.literal.text] : undefined
  if (ts.isUnionTypeNode(type)) {
    const members = type.types.map((member) => literalUnion(member, aliases, depth))
    return members.every((member): member is string[] => member !== undefined) ? [...new Set(members.flat())] : undefined
  }
  if (ts.isTypeReferenceNode(type) && type.typeArguments === undefined && ts.isIdentifier(type.typeName)) {
    const target = aliases.get(type.typeName.text)
    return target === undefined ? undefined : literalUnion(target, aliases, depth + 1)
  }
  return undefined
}

function propertiesOf (declaration: ts.InterfaceDeclaration, file: string, source: ts.SourceFile, aliases: ReadonlyMap<string, ts.TypeNode>): ShapeProperty[] {
  return declaration.members.map((member) => {
    const name = ts.isPropertySignature(member) ? nameOf(member.name) : undefined
    if (!ts.isPropertySignature(member) || name === undefined || member.type === undefined) {
      return fail(file, `interface ${declaration.name.text} has a member that is not a typed property (${normalized(member, source)})`)
    }
    const values = literalUnion(member.type, aliases, 0)
    return { name, required: member.questionToken === undefined, ...(values === undefined ? {} : { values }) }
  })
}

function extendsBase (declaration: ts.InterfaceDeclaration): boolean {
  return (declaration.heritageClauses ?? []).some((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword && clause.types.some((type) => type.expression.getText() === 'IntegrationBase'))
}

/** The shape of every interface that extends `IntegrationBase` in any contracts file, by its `type` literal. */
export function readIntegrationShape (files: readonly SourceText[], integrationTypes: readonly string[]): IntegrationShape {
  if (!SHAPE_FILES.every((name) => files.some((file) => basename(file.path) === name))) return fail('packages/contracts/src', `needs ${SHAPE_FILES.join(' and ')} to read the integration shapes`)
  const sources = files.map((file) => ({ file: file.path, source: parseSource(file.text, file.path) }))
  const aliases = aliasesOf(sources.map(({ source }) => source))
  const interfaces = sources.flatMap(({ file, source }) => source.statements.filter(ts.isInterfaceDeclaration).map((declaration) => ({ file, source, declaration })))
  const base = interfaces.find(({ declaration }) => declaration.name.text === 'IntegrationBase')
  if (base === undefined) return fail('packages/contracts/src/integrations.ts', 'declares no interface IntegrationBase')
  const types: Record<string, ShapeProperty[]> = {}
  for (const { file, source, declaration } of interfaces.filter(({ declaration: candidate }) => extendsBase(candidate))) {
    const properties = propertiesOf(declaration, file, source, aliases)
    const literal = properties.find((property) => property.name === 'type')?.values
    const type = literal?.length === 1 ? literal[0] : undefined
    if (type === undefined) return fail(file, `interface ${declaration.name.text} extends IntegrationBase but has no \`type\` of one string literal`)
    if (!integrationTypes.includes(type)) return fail(file, `interface ${declaration.name.text} has type "${type}", which INTEGRATION_TYPES does not list`)
    if (types[type] !== undefined) return fail(file, `two interfaces have the type "${type}"`)
    types[type] = properties
  }
  const missing = integrationTypes.filter((type) => types[type] === undefined)
  if (missing.length > 0) return fail('packages/contracts/src', `INTEGRATION_TYPES lists ${missing.join(', ')}, which no interface extending IntegrationBase has as its type`)
  return {
    base: propertiesOf(base.declaration, base.file, base.source, aliases),
    types: Object.fromEntries(integrationTypes.map((type) => [type, types[type] as ShapeProperty[]]))
  }
}

/** The members of `interface Manifest` in the contracts' manifest.ts, each with whether it is required and the literals a union of strings allows. */
export function readManifestShape (files: readonly SourceText[]): ManifestShape {
  const file = files.find((candidate) => basename(candidate.path) === MANIFEST_FILE)
  if (file === undefined) return fail('packages/contracts/src', `needs ${MANIFEST_FILE} to read the manifest's members`)
  const source = parseSource(file.text, file.path)
  const declaration = source.statements.find((statement): statement is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(statement) && statement.name.text === 'Manifest')
  if (declaration === undefined) return fail(file.path, 'declares no interface Manifest')
  return { root: propertiesOf(declaration, file.path, source, aliasesOf(files.map((each) => parseSource(each.text, each.path)))) }
}

/**
 * The members of `interface IntegrationNet` in the contracts' protocol file, the servers a protocol reaches: each with whether it is required.
 * Undefined for an Orivon whose protocol declares no `net`, where the file has no such interface either.
 */
export function readNetNeedShape (files: readonly SourceText[]): ShapeProperty[] | undefined {
  const file = files.find((candidate) => basename(candidate.path) === PROTOCOL_FILE)
  if (file === undefined) return fail('packages/contracts/src', `needs ${PROTOCOL_FILE} to read what a server a protocol reaches may declare`)
  const source = parseSource(file.text, file.path)
  const declaration = source.statements.find((statement): statement is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(statement) && statement.name.text === 'IntegrationNet')
  if (declaration === undefined) {
    const protocol = source.statements.find((statement): statement is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(statement) && statement.name.text === 'ProtocolIntegration')
    const declaresNet = protocol?.members.some((member) => ts.isPropertySignature(member) && nameOf(member.name) === 'net') === true
    return declaresNet ? fail(file.path, 'declares no interface IntegrationNet') : undefined
  }
  return propertiesOf(declaration, file.path, source, aliasesOf(files.map((each) => parseSource(each.text, each.path))))
}
