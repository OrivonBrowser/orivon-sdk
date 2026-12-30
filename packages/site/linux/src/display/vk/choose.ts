/// <reference types="@webgpu/types" />
// Which of the browser's adapters a program gets. A computer with two graphics cards can answer with the one the
// browser does not compose on, whose frames never arrive: an adapter counts only once a frame got through.

import { requestDevice } from './adapter.ts'
import { frameThrough, within } from './frame.ts'
import type { Keep, Kept } from './keep.ts'

export interface Card {
  adapter: GPUAdapter
  preference: Kept['preference']
  id: string
  discrete: boolean
  /** The device the frame was tried with, unused: the program's first one, so that trying costs it no second. */
  device?: GPUDevice | undefined
}

/** One card, or both where both hold. With none, `why` is the one line that says it. */
export interface Choice { cards: Card[], why: string }

export type Probe = (device: GPUDevice) => Promise<string | undefined>

export interface Chooser { gpu: GPU, keep: Keep, probe?: Probe }

const WAIT_MS = 10_000
const ORDER: Kept['preference'][] = ['', 'low-power', 'high-performance']

export function idOf (adapter: GPUAdapter): string {
  const info = adapter.info as GPUAdapterInfo | undefined
  return info === undefined ? '' : [info.vendor, info.architecture, info.device, info.description].map(String).join('/')
}

async function ask (gpu: GPU, preference: Kept['preference']): Promise<GPUAdapter | undefined> {
  try {
    return await within(gpu.requestAdapter(preference === '' ? undefined : { powerPreference: preference }), 'requestAdapter', WAIT_MS) ?? undefined
  } catch {
    return undefined
  }
}

async function open (adapter: GPUAdapter): Promise<GPUDevice> {
  const asked = requestDevice(adapter)
  // One that comes after the wait has ended is given back.
  return await within(asked, 'requestDevice', WAIT_MS).catch((e: unknown) => {
    void asked.then(late => { late.destroy() }, () => {})
    throw e
  })
}

async function held (adapter: GPUAdapter, probe: Probe): Promise<{ device: GPUDevice } | { why: string }> {
  let device: GPUDevice
  try {
    device = await open(adapter)
  } catch (e) {
    return { why: e instanceof Error ? e.message : String(e) }
  }
  const why = await probe(device)
  if (why === undefined) return { device }
  device.destroy()
  return { why }
}

/** The kept cards, where each preference still answers with the card it answered before. */
async function again (gpu: GPU, kept: Kept[]): Promise<Card[] | undefined> {
  const cards = await Promise.all(kept.map(async k => {
    const adapter = await ask(gpu, k.preference)
    return adapter !== undefined && idOf(adapter) === k.id ? { ...k, adapter } : undefined
  }))
  return cards.every(c => c !== undefined) ? cards as Card[] : undefined
}

/** Tries the adapters: the default first, then low-power, then high-performance. */
export async function tryAll ({ gpu, keep, probe = frameThrough }: Chooser): Promise<Choice> {
  const adapters = await Promise.all(ORDER.map(async preference => ({ preference, adapter: await ask(gpu, preference) })))
  const [first, low, high] = adapters.map(a => a.adapter)
  // The site may use WebGPU by here (a refusal never gets this far): what is left is no card, or a graphics process that was lost.
  if (first === undefined && low === undefined && high === undefined) return { cards: [], why: 'no WebGPU adapter: the browser gives none now (no graphics card, or its graphics process was lost): start the program again' }
  const discrete = low !== undefined && high !== undefined && idOf(low) !== idOf(high) ? idOf(high) : undefined
  const tried = new Set<GPUAdapter>()
  const refused: string[] = []
  const card = async ({ preference, adapter }: typeof adapters[number]): Promise<Card | undefined> => {
    if (adapter === undefined) return undefined
    tried.add(adapter)
    const got = await held(adapter, probe)
    if ('why' in got) { refused.push(`${preference === '' ? 'default' : preference}: ${got.why}`); return undefined }
    const id = idOf(adapter)
    return { adapter, preference, id, discrete: id === discrete, device: got.device }
  }
  // Where there are two cards both are tried at once, so that the second costs the program no time of its own.
  const other = discrete === undefined || first === undefined ? undefined : adapters.slice(1).find(a => a.adapter !== undefined && idOf(a.adapter) !== idOf(first))
  const cards = (await Promise.all([card(adapters[0] as typeof adapters[number]), other === undefined ? undefined : card(other)])).filter(c => c !== undefined)
  for (const candidate of adapters.slice(1)) {
    if (cards.length > 0) break
    if (candidate.adapter !== undefined && !tried.has(candidate.adapter)) {
      const got = await card(candidate)
      if (got !== undefined) cards.push(got)
    }
  }
  // Only the first keeps its device: a second card is not held awake for a program that may never use it.
  for (const c of cards.slice(1)) { c.device?.destroy(); c.device = undefined }
  if (cards.length === 0) return { cards, why: `no WebGPU adapter draws a frame that arrives (${refused.join('; ')})` }
  await keep.write(cards.map(({ preference, id, discrete: d }) => ({ preference, id, discrete: d })))
  return { cards, why: '' }
}

export async function choose (chooser: Chooser): Promise<Choice> {
  const kept = await chooser.keep.read()
  const cards = kept === undefined ? undefined : await again(chooser.gpu, kept)
  return cards === undefined ? await tryAll(chooser) : { cards, why: '' }
}

/** A device of `card`: the one it was tried with, else a new one from a new adapter of the same card. */
export async function deviceOf (gpu: GPU, card: Card): Promise<GPUDevice> {
  const spare = card.device
  card.device = undefined
  if (spare !== undefined) return spare
  const adapter = await ask(gpu, card.preference)
  if (adapter === undefined || idOf(adapter) !== card.id) throw new Error('the graphics card is no longer there')
  return await open(adapter)
}
