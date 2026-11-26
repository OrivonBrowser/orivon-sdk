// What a `<script>` is, by the rules the HTML standard gives its `type`, and what its text reads that a file answers otherwise.

export type ScriptKind = 'classic' | 'module' | 'importmap' | 'speculationrules' | 'data'

/** The types the standard calls JavaScript MIME type essences; the match is on the whole value, so a parameter makes it another type. */
const JAVASCRIPT_TYPES = new Set([
  'application/ecmascript', 'application/javascript', 'application/x-ecmascript', 'application/x-javascript', 'text/ecmascript',
  'text/javascript', 'text/javascript1.0', 'text/javascript1.1', 'text/javascript1.2', 'text/javascript1.3', 'text/javascript1.4',
  'text/javascript1.5', 'text/jscript', 'text/livescript', 'text/x-ecmascript', 'text/x-javascript'
])

/** What a browser makes of a script with these attributes: code it runs, an import map, rules it reads, or a block of data it ignores. */
export function scriptKind (attrs: ReadonlyMap<string, string>): ScriptKind {
  const type = attrs.get('type')
  const language = attrs.get('language')
  let value: string
  if (type !== undefined) value = type.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
  else if (language !== undefined && language !== '') value = `text/${language}`
  else value = ''
  const lower = value.toLowerCase()
  if (lower === '' || JAVASCRIPT_TYPES.has(lower)) return 'classic'
  if (lower === 'module') return 'module'
  if (lower === 'importmap') return 'importmap'
  if (lower === 'speculationrules') return 'speculationrules'
  return 'data'
}

/** A script that asks for the element it runs in, whose text and address are no longer the page's. */
export const readsCurrentScript = (text: string): boolean => /\bdocument\s*\.\s*currentScript\b/.test(text)
/** A script that asks where it was loaded from, which is now the file it was moved to. */
export const readsImportMeta = (text: string): boolean => /\bimport\s*\.\s*meta\b/.test(text)

/** Whether an address is a `javascript:` one, as a URL parser reads it: leading control characters and spaces go, and so do tabs and line breaks anywhere. */
export function isJavascriptAddress (value: string): boolean {
  return /^javascript:/i.test(value.replace(/^[\u0000- ]+/, '').replace(/[\t\n\r]/g, ''))
}
