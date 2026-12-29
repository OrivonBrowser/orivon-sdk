// Program paths as `file:` addresses, and back.

export const fileUri = (path: string): string => `file://${path.split('/').map(encodeURIComponent).join('/')}`

/** The schemes a program may ask the browser to open. */
export const OPENED = ['http:', 'https:', 'mailto:']

export function openable (uri: string): boolean {
  return URL.canParse(uri) && OPENED.includes(new URL(uri).protocol)
}
