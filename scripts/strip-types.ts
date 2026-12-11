// TypeScript made into the JavaScript a developer would have written: the types are taken out and nothing else moves, so the
// code keeps its lines, its comments and its formatting. A relative import of a `.ts` or `.tsx` file names the `.js` or `.jsx`
// file the twin holds. What has no JavaScript form (an enum, a namespace, a parameter property) is refused by name and line:
// a template is written without it. Node's own type stripping takes no JSX, so this reads the source with the compiler's parser.
import ts from 'typescript'

interface Edit {
  start: number
  end: number
  text: string
  /** A cut of whole lines, which may take one of the blank lines around it. */
  lines?: boolean
}

const RENAMED: Readonly<Record<string, string>> = { '.ts': '.js', '.tsx': '.jsx', '.mts': '.mjs', '.cts': '.cjs' }

/** The JavaScript file name of a TypeScript one: `main.tsx` is `main.jsx`. */
export function javascriptName (path: string): string {
  const found = /\.(?:tsx|ts|mts|cts)$/.exec(path)
  return found === null ? path : `${path.slice(0, found.index)}${RENAMED[found[0]] as string}`
}

/** `source` (the file `fileName`, `.tsx` read with JSX) without its types; throws, naming the line, on what has no JavaScript form. */
export function stripTypes (source: string, fileName: string): string {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind)
  const edits: Edit[] = []
  const lineOf = (at: number): number => file.getLineAndCharacterOfPosition(at).line + 1
  const refuse = (node: ts.Node, what: string): never => {
    throw new Error(`${fileName}:${String(lineOf(node.getStart(file)))}: ${what} has no JavaScript form, so the template cannot hold it`)
  }
  const cut = (start: number, end: number): void => { edits.push({ start, end, text: '' }) }
  // From the start of the line the node opens, with the comments right above it and no blank line between, to the end of the
  // line it closes on.
  const cutLines = (node: ts.Node): void => {
    let start = node.getStart(file)
    for (const range of [...(ts.getLeadingCommentRanges(source, node.getFullStart()) ?? [])].reverse()) {
      const between = source.slice(range.end, start)
      const before = source.slice(source.lastIndexOf('\n', range.pos - 1) + 1, range.pos)
      if (between.split('\n').length > 2 || before.trim() !== '') break
      start = range.pos
    }
    start = source.lastIndexOf('\n', start - 1) + 1
    const newline = source.indexOf('\n', node.end)
    edits.push({ start, end: newline === -1 ? source.length : newline + 1, text: '', lines: true })
  }
  // `<...>` around a list of type arguments or parameters, found from the list's own bounds.
  const cutAngles = (list: ts.NodeArray<ts.Node>): void => {
    cut(source.lastIndexOf('<', list.pos), source.indexOf('>', list.end) + 1)
  }
  // `: Type`, with the spaces before the colon.
  const cutAnnotation = (type: ts.TypeNode): void => {
    let start = type.pos - 1
    while (start > 0 && /[ \t]/.test(source.charAt(start - 1))) start -= 1
    cut(start, type.end)
  }
  const modifier = (node: ts.Node, kinds: readonly ts.SyntaxKind[]): ts.ModifierLike | undefined =>
    (ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined)?.find((one) => kinds.includes(one.kind))
  const relative = (literal: ts.Expression | undefined): void => {
    if (literal === undefined || !ts.isStringLiteral(literal) || !literal.text.startsWith('.')) return
    const renamed = javascriptName(literal.text)
    if (renamed !== literal.text) edits.push({ start: literal.getStart(file) + 1, end: literal.end - 1, text: renamed })
  }
  const visit = (node: ts.Node): void => {
    // A type is cut whole where it is written, so nothing inside one is visited; `Base<T>` after `extends` is an expression.
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return
    if (ts.isEnumDeclaration(node)) refuse(node, 'an enum')
    if (ts.isModuleDeclaration(node) && modifier(node, [ts.SyntaxKind.DeclareKeyword]) === undefined) refuse(node, 'a namespace')
    if (ts.isParameter(node) && modifier(node, [ts.SyntaxKind.PublicKeyword, ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword, ts.SyntaxKind.ReadonlyKeyword]) !== undefined) refuse(node, 'a parameter property')
    if (ts.isTypeAssertionExpression(node)) refuse(node, 'a type assertion written <Type>value')
    const accessibility = modifier(node, [ts.SyntaxKind.PublicKeyword, ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword, ts.SyntaxKind.AbstractKeyword, ts.SyntaxKind.OverrideKeyword, ts.SyntaxKind.ReadonlyKeyword])
    if (accessibility !== undefined) refuse(node, `the modifier ${accessibility.getText(file)}`)
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || modifier(node, [ts.SyntaxKind.DeclareKeyword]) !== undefined) return cutLines(node)
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.body === undefined) return cutLines(node)
    if (ts.isImportDeclaration(node)) {
      if (node.importClause?.isTypeOnly === true) return cutLines(node)
      const named = node.importClause?.namedBindings
      if (named !== undefined && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((one) => one.isTypeOnly) && node.importClause?.name === undefined) return cutLines(node)
      relative(node.moduleSpecifier)
    }
    if (ts.isExportDeclaration(node)) {
      if (node.isTypeOnly) return cutLines(node)
      relative(node.moduleSpecifier)
    }
    if ((ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) && node.isTypeOnly) {
      const after = /^\s*,\s*/.exec(source.slice(node.end))
      const before = after === null ? /,\s*$/.exec(source.slice(0, node.getStart(file))) : null
      return cut(before === null ? node.getStart(file) : before.index, node.end + (after === null ? 0 : after[0].length))
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) relative(node.arguments[0])
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) cut(node.expression.end, node.end)
    if (ts.isHeritageClause(node) && node.token === ts.SyntaxKind.ImplementsKeyword) {
      let start = node.getStart(file)
      while (start > 0 && /[ \t]/.test(source.charAt(start - 1))) start -= 1
      return cut(start, node.end)
    }
    if ('typeArguments' in node && node.typeArguments !== undefined) cutAngles(node.typeArguments as ts.NodeArray<ts.Node>)
    if ('typeParameters' in node && node.typeParameters !== undefined && !ts.isInterfaceDeclaration(node) && !ts.isTypeAliasDeclaration(node)) cutAngles(node.typeParameters as ts.NodeArray<ts.Node>)
    if ('questionToken' in node && node.questionToken !== undefined && (ts.isParameter(node) || ts.isPropertyDeclaration(node))) {
      const token = node.questionToken as ts.Node
      cut(token.getStart(file), token.end)
    }
    if ('exclamationToken' in node && node.exclamationToken !== undefined && (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node))) {
      const token = node.exclamationToken as ts.Node
      cut(token.getStart(file), token.end)
    }
    if (ts.isParameter(node) && ts.isIdentifier(node.name) && node.name.text === 'this') {
      const after = /^\s*,\s*/.exec(source.slice(node.end))
      return cut(node.getStart(file), node.end + (after === null ? 0 : after[0].length))
    }
    if ('type' in node && node.type !== undefined && !ts.isAsExpression(node) && !ts.isSatisfiesExpression(node)) cutAnnotation(node.type as ts.TypeNode)
    ts.forEachChild(node, visit)
  }
  ts.forEachChild(file, visit)
  const ordered = mergeLines(edits.sort((a, b) => a.start - b.start || b.end - a.end), source)
  let text = ''
  let at = 0
  for (const edit of ordered) {
    if (edit.start < at) continue
    text += source.slice(at, edit.start) + edit.text
    at = edit.end
  }
  return text + source.slice(at)
}

/** A `<script>` block of a component, its opening tag in `open` and its code in `body`. */
const SCRIPT_BLOCK = /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/g
const TYPESCRIPT_LANG = /\s+lang=(["'])ts\1/

/**
 * A Vue or Svelte component (`.vue`, `.svelte`) without its types: each script block whose tag says `lang="ts"` loses that
 * attribute and is stripped as `stripTypes` strips a file, at the lines it stands on in the component, so a refusal names the
 * component's own line. The markup is left as it is, so a template holds no TypeScript of its own.
 */
export function stripComponentTypes (source: string, fileName: string): string {
  return source.replace(SCRIPT_BLOCK, (whole, open: string, body: string, close: string, at: number) => {
    if (!TYPESCRIPT_LANG.test(open)) return whole
    const before = '\n'.repeat(source.slice(0, at + open.length).split('\n').length - 1)
    const stripped = stripTypes(`${before}${body}`, fileName)
    if (!stripped.startsWith(before)) throw new Error(`${fileName}: the lines above a script block moved as its types were taken out`)
    return `${open.replace(TYPESCRIPT_LANG, '')}${stripped.slice(before.length)}${close}`
  })
}

/**
 * The cuts with each run of touching line cuts made one; a run with a blank line on both sides takes the one after it, so taking
 * out a declaration that stood between two blank lines leaves one.
 */
function mergeLines (edits: readonly Edit[], source: string): Edit[] {
  const merged: Edit[] = []
  for (const edit of edits) {
    const last = merged.at(-1)
    if (last?.lines === true && edit.lines === true && last.end === edit.start) last.end = edit.end
    else merged.push({ ...edit })
  }
  for (const edit of merged) {
    const blankBefore = edit.start === 0 || source.slice(0, edit.start).endsWith('\n\n')
    if (edit.lines === true && blankBefore && source.charAt(edit.end) === '\n') edit.end += 1
  }
  return merged
}
