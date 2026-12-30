// A decoder Worker: one program's OpenGL ES and Vulkan, served by createGpuServer.
import { Budget } from '../budget.ts'
import { createGpuServer, type GpuServer } from '../gl/server.ts'
import { useBudget } from '../gl/group.ts'
import type { Source } from '../vk/adapter.ts'
import { frameThrough, type Take } from '../vk/frame.ts'
import { loadTranslator, vkApi } from '../vk/index.ts'
import type { Translator } from '../vk/naga.ts'
import { Sent } from './frames.ts'
import { HIGHS, type FromDecoder, type ToDecoder } from './protocol.ts'

export interface DecoderScope {
  onmessage: ((event: MessageEvent<ToDecoder>) => void) | null
  postMessage (message: FromDecoder, transfer?: Transferable[]): void
  close (): void
}

export function serveDecoder (scope: DecoderScope, gpu: () => GPU | undefined = () => (navigator as Navigator & { gpu?: GPU }).gpu): void {
  const post = (message: FromDecoder, transfer: Transferable[] = []): void => { scope.postMessage(message, transfer) }
  const log = (text: string): void => { post({ type: 'log', text }) }
  const frames = new Sent(post)
  let server: GpuServer | undefined
  let allowed: Promise<GPU | undefined> | undefined
  let answer: (yes: boolean) => void = () => {}
  // The person is asked by the page, once, through the display Worker.
  const source = (): Source => (allowed ??= new Promise(resolve => {
    answer = yes => { resolve(yes ? gpu() : undefined) }
    post({ type: 'gpu-ask' })
  }))
  const probes = new Map<number, (arrived: boolean | undefined) => void>()
  let probe = 0
  const shown: Take = async bitmap => await new Promise(resolve => {
    probes.set(++probe, resolve)
    post({ type: 'probe', id: probe, bitmap }, [bitmap])
  })
  let takes = false
  const highs: number[] = []
  let asked = false
  const tokenHigh = (): number => {
    const high = highs.pop()
    if (highs.length < HIGHS / 2 && !asked) { asked = true; post({ type: 'more-highs' }) }
    if (high === undefined) throw new Error('too many graphics connections at once')
    return high
  }

  const start = (translatorUrl: string, count: Budget): GpuServer => {
    let translator: Promise<Translator> | undefined
    const send = (message: Extract<FromDecoder, { type: 'host' }>['message']): void => { post({ type: 'host', message }) }
    // A fetch that failed is asked again by the next shader.
    const load = async (): Promise<Translator> => await (translator ??= loadTranslator(translatorUrl).catch((e: unknown) => { translator = undefined; throw e }))
    let made: ReturnType<typeof vkApi> | undefined
    const vk: ReturnType<typeof vkApi> = { open: (...args) => (made ??= vkApi({ gpu: source(), translator: load, frames, log, send, count, ...(takes ? { probe: async (device: GPUDevice) => await frameThrough(device, shown) } : {}) })).open(...args) }
    return createGpuServer(send, frames, { vk }, { log, tokenHigh })
  }

  scope.onmessage = ({ data }) => {
    switch (data.type) {
      case 'start':
        const budget = new Budget(data.budget, data.slot, data.program)
        useBudget(budget)
        highs.push(...data.highs)
        takes = data.takes
        server = start(data.translatorUrl, budget)
        break
      case 'from': server?.receive(data.message); break
      case 'shown': frames.shown(data.token); break
      case 'unseen': frames.unseen(data.high, data.on); break
      case 'gpu': answer(data.allowed); break
      case 'probed': probes.get(data.id)?.(data.arrived ?? undefined); probes.delete(data.id); break
      case 'highs': asked = false; highs.push(...data.highs); break
      case 'end': server?.close(); post({ type: 'ended' }); scope.close(); break
    }
  }
}
