// The page a `data:` address of `text/html` holds, read as a browser reads the address (the Fetch standard's data: URL processor), so that a frame whose `src` is one is read
// as a frame whose `srcdoc` holds the same text. An address of another type, or whose body does not decode, holds no page.
import { asParsed } from './page-script.ts'

const BLANK = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g
const BASE64_MARK = /;[ ]*base64$/i
const BASE64_ALPHABET = /^[A-Za-z0-9+/]*$/

const hexValue = (byte: number | undefined): number => {
  if (byte === undefined) return -1
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10
  return -1
}

/** The bytes of `text` with each `%` and two hexadecimal digits taken for the byte they write; a `%` that starts no escape stays. */
function percentDecode (text: string): Uint8Array {
  const bytes = new TextEncoder().encode(text)
  const out = new Uint8Array(bytes.length)
  let length = 0
  for (let at = 0; at < bytes.length; at += 1) {
    const high = bytes[at] === 0x25 ? hexValue(bytes[at + 1]) : -1
    const low = high < 0 ? -1 : hexValue(bytes[at + 2])
    if (low < 0) {
      out[length] = bytes[at] as number
    } else {
      out[length] = high * 16 + low
      at += 2
    }
    length += 1
  }
  return out.subarray(0, length)
}

/** The bytes a base64 text writes, read as the standard's forgiving decoder does: blanks go, up to two trailing `=` go when the length allows, and anything else that is not base64 fails. */
function base64Decode (text: string): Uint8Array | undefined {
  let data = text.replace(/[\t\n\f\r ]/g, '')
  if (data.length % 4 === 0) data = data.replace(/={1,2}$/, '')
  if (data.length % 4 === 1 || !BASE64_ALPHABET.test(data)) return undefined
  return Buffer.from(data, 'base64')
}

/** The charset a MIME type names, when a browser reads that one; a type that names none or an unknown one is read as UTF-8, which is what the markup of a script is in. */
function decoderOf (parameters: readonly string[]): TextDecoder {
  for (const parameter of parameters) {
    const [name, ...value] = parameter.split('=')
    if (name?.trim().toLowerCase() !== 'charset') continue
    try {
      return new TextDecoder(value.join('=').trim().replace(/^"(.*)"$/, '$1'))
    } catch {
      break
    }
  }
  return new TextDecoder()
}

/** The text of the page `address` holds, or undefined when it is no `data:` address, its type is not `text/html`, or its body does not decode. */
export function readDataPage (address: string): string | undefined {
  const parsed = asParsed(address).replace(/[\u0000- ]+$/, '')
  if (!/^data:/i.test(parsed)) return undefined
  const input = parsed.slice('data:'.length).replace(/#.*$/s, '')
  const comma = input.indexOf(',')
  if (comma === -1) return undefined
  let type = input.slice(0, comma).replace(BLANK, '')
  let body = percentDecode(input.slice(comma + 1))
  if (BASE64_MARK.test(type)) {
    const decoded = base64Decode(Buffer.from(body).toString('latin1'))
    if (decoded === undefined) return undefined
    body = decoded
    type = type.replace(BASE64_MARK, '')
  }
  const [essence, ...parameters] = type.split(';')
  if ((essence ?? '').trim().toLowerCase() !== 'text/html') return undefined
  return decoderOf(parameters).decode(body)
}
