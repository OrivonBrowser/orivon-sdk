// What a window says about itself, read from its properties.
import { Atom, type Atoms } from './atoms.js'
import { compoundText } from './compound.js'
import type { Property, Requests } from './x11/requests.js'

export interface Facts {
  title: string
  appId: string
  transientFor: number | undefined
  types: number[]
  states: number[]
  protocols: number[]
  /** WM_NORMAL_HINTS */
  position: boolean
  min: { width: number, height: number }
  max: { width: number, height: number }
  /** WM_HINTS says the program takes the keyboard itself, or not at all. */
  noInput: boolean
  /** _MOTIF_WM_HINTS asks for no frame. */
  bare: boolean
}

export const words = (property: Property | undefined): number[] => {
  if (property?.format !== 32) return []
  const view = new DataView(property.data.buffer, property.data.byteOffset, property.data.byteLength)
  return Array.from({ length: property.data.byteLength >> 2 }, (_, i) => view.getUint32(i * 4, true))
}

const decode = (property: Property | undefined, utf8: boolean): string =>
  property?.format === 8 ? new TextDecoder(utf8 ? 'utf-8' : 'latin1').decode(property.data).replace(/\0+$/, '') : ''

/** The properties a window's facts are read from: a change of another one, as a key's time, asks nothing. */
export const isFact = (atoms: Atoms, name: number): boolean => name === Atom.wmName || name === Atom.wmClass || name === Atom.wmTransientFor || name === Atom.wmNormalHints || name === Atom.wmHints ||
  [atoms._NET_WM_NAME, atoms._NET_WM_WINDOW_TYPE, atoms._NET_WM_STATE, atoms.WM_PROTOCOLS, atoms._MOTIF_WM_HINTS].includes(name)

export async function readFacts (x: Requests, atoms: Atoms, window: number): Promise<Facts> {
  const get = (name: number): Promise<Property | undefined> => x.property(window, name, false, 4096)
  const [netName, name, cls, transient, types, states, protocols, hints, wmHints, motif] = await Promise.all([
    get(atoms._NET_WM_NAME), get(Atom.wmName), get(Atom.wmClass), get(Atom.wmTransientFor), get(atoms._NET_WM_WINDOW_TYPE),
    get(atoms._NET_WM_STATE), get(atoms.WM_PROTOCOLS), get(Atom.wmNormalHints), get(Atom.wmHints), get(atoms._MOTIF_WM_HINTS),
  ])
  const size = words(hints)
  const flags = size[0] ?? 0
  const pair = (at: number, on: number): { width: number, height: number } =>
    (flags & on) !== 0 ? { width: size[at] ?? 0, height: size[at + 1] ?? 0 } : { width: 0, height: 0 }
  const classes = decode(cls, false).split('\0')
  const decorations = words(motif)
  const [hinted = 0, input = 1] = words(wmHints)
  return {
    title: decode(netName, true) || (name?.type === atoms.COMPOUND_TEXT && name.format === 8 ? compoundText(name.data).replace(/\0+$/, '') : decode(name, name?.type === atoms.UTF8_STRING)),
    appId: classes[1] ?? classes[0] ?? '',
    transientFor: words(transient)[0],
    types: words(types),
    states: words(states),
    protocols: words(protocols),
    position: (flags & (1 | 4)) !== 0,
    min: pair(5, 16),
    max: pair(7, 32),
    noInput: (hinted & 1) !== 0 && input === 0,
    bare: ((decorations[0] ?? 0) & 2) !== 0 && decorations[2] === 0,
  }
}
