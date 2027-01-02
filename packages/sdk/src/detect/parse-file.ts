// The one way a whole file is given to TypeScript's parser. Code nested deeper than the parser's call stack is a fault of
// the file, which has to be named; and the parser's own search for `import.meta`, which makes a file a module, recurses
// down the whole tree, so it is done here with a walk of the SDK's.
import type TypeScript from 'typescript'
import * as words from '../words.ts'
import { walk } from './walk.ts'

type Ts = typeof TypeScript

export class TooDeep extends Error {
  file: string

  constructor (file: string) {
    super(`${file} ${words.nestedTooDeep}`)
    this.name = 'TooDeep'
    this.file = file
  }
}

/** What the parser keeps, and its types leave out: the node that shows a file is a module. */
type Indicated = TypeScript.SourceFile & { externalModuleIndicator?: TypeScript.Node | undefined }

/** As the parser decides it: an import or an export at the top, else an `import.meta` anywhere. */
function markModule (ts: Ts, file: Indicated): void {
  file.externalModuleIndicator = file.statements.find((statement) =>
    ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) || ts.isExportAssignment(statement) ||
    (ts.isImportEqualsDeclaration(statement) && ts.isExternalModuleReference(statement.moduleReference)) ||
    (ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)))
  if (file.externalModuleIndicator !== undefined) return
  walk(file, (node) => {
    if (!ts.isMetaProperty(node) || node.keywordToken !== ts.SyntaxKind.ImportKeyword || node.name.text !== 'meta') return undefined
    file.externalModuleIndicator = node
    return 'stop'
  })
}

/** `text`, the source of `file`, parsed as `kind`, each node knowing its parent; a `TooDeep` where the parser runs out of stack. */
export function sourceFileOf (ts: Ts, file: string, text: string, kind: TypeScript.ScriptKind): TypeScript.SourceFile {
  const how: TypeScript.CreateSourceFileOptions = { languageVersion: ts.ScriptTarget.Latest, setExternalModuleIndicator: (parsed) => { markModule(ts, parsed) } }
  try {
    return ts.createSourceFile(file, text, how, true, kind)
  } catch (error) {
    if (error instanceof RangeError && error.message.includes('call stack')) throw new TooDeep(file)
    throw error
  }
}
