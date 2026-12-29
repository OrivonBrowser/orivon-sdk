// One D-Bus message: its header, its body left as bytes until somebody asks for the values.

import { isBusName, isInterfaceName, isMemberName, isObjectPath, parseSignature, WireError } from './signature.js'
import { marshal, Reader, unmarshal, Variant, Writer, type Value } from './values.js'

export const METHOD_CALL = 1
export const METHOD_RETURN = 2
export const ERROR = 3
export const SIGNAL = 4
export const NO_REPLY_EXPECTED = 1

export const MAX_MESSAGE = 32 * 1024 * 1024
export const MAX_FILES_PER_MESSAGE = 16

export interface Message {
  type: number
  flags: number
  serial: number
  path?: string
  interface?: string
  member?: string
  errorName?: string
  replySerial?: number
  destination?: string
  sender?: string
  signature: string
  files: number
  little: boolean
  body: Uint8Array
}

const FIELD_TYPES = ['', 'o', 's', 's', 's', 'u', 's', 's', 'g', 'u']
const HEADER_ARRAY = parseSignature('a(yv)')[0] as ReturnType<typeof parseSignature>[number]

/** The whole length of the message that starts `head` (at least 16 bytes). */
export function messageLength (head: Uint8Array): number {
  const mark = head[0]
  if (mark !== 0x6c && mark !== 0x42) throw new WireError('unknown byte order')
  if (head[3] !== 1) throw new WireError('unknown protocol version')
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength)
  const little = mark === 0x6c
  const body = view.getUint32(4, little)
  const fields = view.getUint32(12, little)
  if (fields > MAX_MESSAGE || body > MAX_MESSAGE) throw new WireError('message too long')
  const total = Math.ceil((16 + fields) / 8) * 8 + body
  if (total > MAX_MESSAGE) throw new WireError('message too long')
  return total
}

export function parseMessage (bytes: Uint8Array): Message {
  const little = bytes[0] === 0x6c
  const reader = new Reader(bytes, little, 1)
  const type = reader.byte()
  const flags = reader.byte()
  reader.byte()
  const length = reader.uint32()
  const serial = reader.uint32()
  if (type < 1 || type > 4) throw new WireError('unknown message type')
  if (serial === 0) throw new WireError('serial is zero')
  const message: Message = { type, flags, serial, signature: '', files: 0, little, body: new Uint8Array(0) }
  const fields = reader.value(HEADER_ARRAY) as readonly (readonly Value[])[]
  for (const [code, variant] of fields as readonly [number, Variant][]) {
    if (code === 0) throw new WireError('header field 0')
    if (code >= FIELD_TYPES.length) continue
    if (variant.signature !== FIELD_TYPES[code]) throw new WireError('header field of the wrong type')
    const value = variant.value
    if (code === 1) message.path = value as string
    else if (code === 2) message.interface = value as string
    else if (code === 3) message.member = value as string
    else if (code === 4) message.errorName = value as string
    else if (code === 5) message.replySerial = value as number
    else if (code === 6) message.destination = value as string
    else if (code === 7) message.sender = value as string
    else if (code === 8) message.signature = value as string
    else message.files = value as number
  }
  reader.align(8)
  if (bytes.length - reader.at !== length) throw new WireError('body length does not match')
  message.body = bytes.slice(reader.at)
  check(message)
  return message
}

function check (m: Message): void {
  const bad = (what: string): never => { throw new WireError(what) }
  if (m.path !== undefined && !isObjectPath(m.path)) bad('bad path')
  if (m.interface !== undefined && !isInterfaceName(m.interface)) bad('bad interface name')
  if (m.member !== undefined && !isMemberName(m.member)) bad('bad member name')
  if (m.errorName !== undefined && !isInterfaceName(m.errorName)) bad('bad error name')
  if (m.destination !== undefined && !isBusName(m.destination)) bad('bad destination')
  if (m.files > MAX_FILES_PER_MESSAGE) bad('too many files in one message')
  if (m.type === METHOD_CALL && (m.path === undefined || m.member === undefined)) bad('method call without path or member')
  if (m.type === SIGNAL && (m.path === undefined || m.member === undefined || m.interface === undefined)) bad('signal without path, interface or member')
  if ((m.type === METHOD_RETURN || m.type === ERROR) && (m.replySerial === undefined || m.replySerial === 0)) bad('reply without reply serial')
  if (m.type === ERROR && m.errorName === undefined) bad('error without a name')
}

export function serialize (m: Message): Uint8Array {
  const fields: [number, Variant][] = []
  const add = (code: number, value: Value | undefined): void => {
    if (value !== undefined) fields.push([code, new Variant(FIELD_TYPES[code] as string, value)])
  }
  add(1, m.path); add(2, m.interface); add(3, m.member); add(4, m.errorName); add(5, m.replySerial)
  add(6, m.destination); add(7, m.sender); add(8, m.signature === '' ? undefined : m.signature)
  add(9, m.files === 0 ? undefined : m.files)
  // Sent on in little-endian, which a body that came otherwise is written again in.
  const data = m.little ? m.body : marshal(m.signature, bodyOf(m))
  const writer = new Writer()
  writer.byte(0x6c); writer.byte(m.type); writer.byte(m.flags); writer.byte(1)
  writer.uint32(data.length); writer.uint32(m.serial)
  writer.value(HEADER_ARRAY, fields)
  writer.align(8)
  writer.raw(data)
  return writer.take()
}

/** The values of the body; throws `WireError` when they do not match the signature. */
export const bodyOf = (m: Message): Value[] => unmarshal(m.signature, m.body, m.little)

export function body (signature: string, values: readonly Value[]): { signature: string, body: Uint8Array, little: true } {
  return { signature, body: marshal(signature, values), little: true }
}
