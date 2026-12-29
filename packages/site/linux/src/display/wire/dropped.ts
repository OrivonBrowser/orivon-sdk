// What a drop from outside the page offers, as a Linux file manager or browser would.

/** What programs ask for when they mean text, by the names X11 left behind. */
const TEXT = ['text/plain;charset=utf-8', 'text/plain', 'UTF8_STRING', 'STRING', 'TEXT']

const pathOf = (uri: string): string => uri.startsWith('file://') ? uri.slice(7).split('/').map(decodeURIComponent).join('/') : uri

/** Files by their addresses, or the text or link that was dragged: one entry a MIME type. */
export function dragged (uris: readonly string[], text: Readonly<Record<string, string>> = {}): Map<string, string> {
  const offers = new Map<string, string>()
  if (uris.length > 0) {
    offers.set('text/uri-list', uris.map((uri) => `${uri}\r\n`).join(''))
    for (const type of TEXT) offers.set(type, uris.map(pathOf).join('\n'))
    return offers
  }
  for (const [type, value] of Object.entries(text)) offers.set(type, value)
  const plain = text['text/plain'] ?? text['text/uri-list']
  if (plain !== undefined) for (const type of TEXT) offers.set(type, plain)
  return offers
}
