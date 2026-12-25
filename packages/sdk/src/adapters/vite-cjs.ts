// A CommonJS file under Vite's dev server, where a plugin's replacements meet it: the module of a plugin, or a package one
// replaces, which Vite's optimizer is told to leave so that the plugin's module can stand in its place, and so serves as it is
// written, with no export a page could import. The file is wrapped here: what it requires by a written name is imported, what
// it sets on `module.exports` is the default export, and each name it writes on `exports` is one too. A `build` of Vite reads
// CommonJS itself. A require by a name the code computes, or a cycle of requires, is not answered.
import { loadsIn } from '../detect/loads.ts'

const ESM = /^\s*(?:import\s*(?:[\w*{'"]|$)|export\s+(?:\*|\{|default\b|const\b|let\b|var\b|function\b|class\b|async\b))/m
const CJS = /\bmodule\.exports\b|\bexports(?:\.[A-Za-z_$]|\[)|\brequire\s*\(|Object\.defineProperty\(\s*exports\b/
const NAMED = [/(?:^|[^.\w$])(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=(?!=)/g, /Object\.defineProperty\(\s*exports\s*,\s*['"]([A-Za-z_$][\w$]*)['"]/g]

/** Whether `code`, of the file `id`, is CommonJS. */
export const isCommonJs = (id: string, code: string): boolean => /\.cjs$/.test(id) || (/\.js$/.test(id) && !ESM.test(code) && CJS.test(code))

/** `code` as a module with the exports CommonJS gives it. */
export function asModule (code: string): string {
  const specifiers = [...new Set(loadsIn(code).map((load) => load.specifier))]
  const imports = specifiers.map((specifier, at) => `import * as __orivonRequired${String(at)} from ${JSON.stringify(specifier)}`)
  const rows = specifiers.map((specifier, at) => `${JSON.stringify(specifier)}: __orivonRequired${String(at)}`)
  const names = [...new Set(NAMED.flatMap((pattern) => [...code.matchAll(pattern)].map((found) => found[1] as string)))].filter((name) => name !== 'default' && name !== '__esModule')
  return [
    ...imports,
    `const __orivonRows = { __proto__: null, ${rows.join(', ')} }`,
    'const __orivonModule = { exports: {} }',
    ';(function (module, exports, require) {',
    code.replace(/^#![^\n]*/, ''),
    '}).call(__orivonModule.exports, __orivonModule, __orivonModule.exports, (name) => {',
    '  const found = __orivonRows[name]',
    "  if (found === undefined) throw new Error(`Cannot find module '${name}'`)",
    '  return found.default ?? found',
    '})',
    'export default __orivonModule.exports.__esModule ? __orivonModule.exports.default : __orivonModule.exports',
    ...names.flatMap((name, at) => [`const __orivonName${String(at)} = __orivonModule.exports[${JSON.stringify(name)}]`, `export { __orivonName${String(at)} as ${name} }`])
  ].join('\n')
}
