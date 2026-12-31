/// <reference types="@webgpu/types" />
// One program's Vulkan connection: the records of its ring, done in order on the browser's WebGPU.

import { again } from '../again.ts'
import { allowedGpu, hello, type Source } from './adapter.ts'
import { ByteCopy } from './bytes.ts'
import { choose, deviceOf, tryAll, type Chooser, type Choice, type Probe } from './choose.ts'
import { Clearer } from './clear.ts'
import { Sums } from './query.ts'
import { Copies } from './alias.ts'
import { Fans } from './fan.ts'
import { storedKeep, type Keep } from './keep.ts'
import { Resolver } from './resolve.ts'
import type { Shared } from './commands.ts'
import { PushRing } from './push.ts'
import { ProgramMemory } from './memory.ts'
import { OtherBuild, type Translator } from './naga.ts'
import { Objects } from './objects.ts'
import { Pipelines, type Pipeline } from './pipelines.ts'
import { Swapchains, type Frames } from './present.ts'
import { Queue } from './queue.ts'
import { RingServer } from './ring.ts'
import { Blitter } from './blit.ts'
import { fail, OP, ProtocolError, STATUS, VK, type Reader } from './wire.ts'

export type { Frames }
export { vkApi } from './server.ts'
export { loadTranslator } from './naga.ts'

export interface VkOptions {
  /** The program's memory, and where in it the ring's file lies (the memfd's view). */
  memory: WebAssembly.Memory
  address: number
  /** Unique in this display: the high half of a frame token. */
  conn: number
  gpu: Source
  translator: () => Promise<Translator>
  frames: Frames
  log: (text: string) => void
  /** Where the card that held is kept, and how one is tried: the page's own unless a test says. */
  keep?: Keep
  probe?: Probe
}

interface Ready { card: number, device: GPUDevice, shared: Shared, pipelines: Pipelines, queue: Queue, swapchains: Swapchains }

const MAX_PIPELINES = 16384

export class VkConnection {
  private readonly options: VkOptions
  private readonly ring: RingServer
  private readonly memory: ProgramMemory
  private readonly objects: Objects
  private readonly made = new Map<number, Pipeline>()
  private readonly said = new Set<string>()
  private readonly keep: Keep
  private gpu: GPU | undefined
  private choice: Choice | undefined
  /** The program's devices that are not destroyed: all of them are one device here, on one card. */
  private readonly devices = new Set<number>()
  private state: Ready | undefined
  private closed = false
  /** The device is lost: the next one asked for takes its place. */
  private lost = false
  private readonly again = again()
  /** Settles when the connection has ended. */
  readonly ended: Promise<void>

  constructor (options: VkOptions) {
    this.options = options
    this.keep = options.keep ?? storedKeep()
    this.memory = new ProgramMemory(options.memory)
    this.objects = new Objects(() => this.ready().device)
    this.ring = new RingServer(options.memory, options.address, options.conn)
    this.ended = this.ring.run((op, args) => this.record(op, args)).catch((e: unknown) => {
      options.log(`orivon vulkan: ${e instanceof Error ? e.message : String(e)}; the connection ends`)
      this.ring.close()
    })
  }

  hush (on: boolean): void { this.ring.hush(on) }

  close (): void {
    this.closed = true
    this.ring.close()
    this.state?.device.destroy()
    this.state = undefined
    this.giveBack()
  }

  /** The devices cards were tried with and no program took. */
  private giveBack (): void {
    for (const card of this.choice?.cards ?? []) {
      card.device?.destroy()
      card.device = undefined
    }
  }

  private once (text: string, kind = 'not supported: '): void {
    if (this.said.has(text) || this.said.size > 100) return
    this.said.add(text)
    this.options.log(`orivon vulkan: ${kind}${text}`)
  }

  private ready (): Ready {
    return this.state ?? fail('no device yet')
  }

  private async chosen (): Promise<Choice> {
    if (this.choice !== undefined) return this.choice
    this.gpu = await allowedGpu(this.options.gpu)
    this.choice = this.gpu === undefined
      ? { cards: [], why: 'no WebGPU adapter: the site has none, or was not granted it' }
      : await this.cards(this.chooser(this.gpu))
    if (this.closed) this.giveBack()
    if (this.choice.cards.length === 0) this.options.log(`orivon vulkan: ${this.choice.why}`)
    return this.choice
  }

  /** The cards, asked for again where none answers or holds. */
  private async cards (chooser: Chooser): Promise<Choice> {
    let none: Choice = { cards: [], why: 'the connection ended' }
    let first = true
    return await this.again(async () => {
      if (this.closed) return none
      const choice = first ? await choose(chooser) : await tryAll(chooser)
      first = false
      if (choice.cards.length > 0) return choice
      none = choice
      return undefined
    }) ?? none
  }

  private chooser (gpu: GPU): Chooser {
    const { probe } = this.options
    return { gpu, keep: this.keep, ...(probe === undefined ? {} : { probe }) }
  }

  /** A device that is still there when the program gets it. */
  private async lasting (index: number): Promise<GPUDevice | undefined> {
    return await this.again(async () => {
      const device = await this.device(index)
      if (device === undefined) return undefined
      const gone = await Promise.race([device.lost, new Promise<undefined>(resolve => { setTimeout(resolve, 0) })])
      if (gone === undefined) return device
      this.options.log(`orivon vulkan: the device was lost before it was used: ${gone.message}`)
      device.destroy()
      return undefined
    })
  }

  /** A device of the `index`th card; where the kept card fails here, the cards are tried once more. */
  private async device (index: number): Promise<GPUDevice | undefined> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const card = this.choice?.cards[index] ?? this.choice?.cards[0]
      const gpu = this.gpu
      if (gpu === undefined) return undefined
      if (card === undefined) {
        if (attempt === 0) this.choice = await tryAll(this.chooser(gpu))
        continue
      }
      try {
        return await deviceOf(gpu, card)
      } catch (e) {
        this.options.log(`orivon vulkan: no device: ${e instanceof Error ? e.message : String(e)}`)
        await this.keep.forget()
        if (attempt === 0) this.choice = await tryAll(this.chooser(gpu))
      }
    }
    return undefined
  }

  private leave (): void {
    this.state?.shared.copies.drop()
    this.objects.spare = undefined
    this.state?.device.destroy()
    this.state = undefined
    this.made.clear()
  }

  private async open (id: number, index: number): Promise<number> {
    if (this.state !== undefined) {
      if (this.lost) {
        // The program has destroyed what it made on the lost one, as Vulkan asks of it, and starts again, on the card
        // the same choice now gives.
        this.leave()
        this.devices.clear()
        await this.keep.forget()
        if (this.gpu !== undefined) this.choice = await tryAll(this.chooser(this.gpu))
        this.lost = false
        this.ring.status(STATUS.lost, 0)
      } else if (this.state.card === index) {
        this.devices.add(id)
        return VK.success
      } else if (this.devices.size > 0) {
        this.once('devices on two graphics cards at once')
        return VK.initFailed
      } else {
        this.leave()
      }
    }
    await this.chosen()
    const device = await this.lasting(index)
    if (device === undefined) return VK.initFailed
    if (this.closed) { device.destroy(); return VK.initFailed }
    const report = (): void => {
      if (this.state !== undefined && this.state.device !== device) return
      this.lost = true
      // The next visit tries the cards anew: this one may be why.
      void this.keep.forget()
      this.ring.status(STATUS.lost, 1)
    }
    // A card that was reset or taken away finishes every submit without a word: the program hears of it here.
    void device.lost.then(({ reason, message }) => {
      if (reason === 'destroyed') return
      this.options.log(`orivon vulkan: the graphics card was lost: ${message}`)
      report()
    })
    device.addEventListener('uncapturederror', e => { this.once(e.error.message) })
    const shared: Shared = { device, objects: this.objects, pipelines: this.made, push: new PushRing(device), blitter: new Blitter(device), bytes: new ByteCopy(device), clearer: new Clearer(device), sums: new Sums(device), resolver: new Resolver(device), fans: new Fans(device), copies: new Copies(device, this.objects), ids: new WeakMap(), counter: { value: 0 }, pushOnly: new Map(), empty: new Map() }
    this.objects.spare = () => { shared.copies.drop() }
    this.devices.add(id)
    this.state = {
      card: index,
      device,
      shared,
      pipelines: new Pipelines(device, this.objects, this.options.translator),
      queue: new Queue(shared, this.memory, text => { this.once(text) }, {
        completed: serial => { this.ring.status(STATUS.completed, serial) },
        lost: report,
      }),
      swapchains: new Swapchains(device, this.objects, this.options.frames, this.options.conn),
    }
    return VK.success
  }

  /** Runs a call, turning what WebGPU refuses into a status and a line. */
  private async attempt (work: () => void | Promise<void>): Promise<number> {
    const device = this.ready().device
    device.pushErrorScope('validation')
    let failed: string | undefined
    try {
      await work()
    } catch (e) {
      if (!(e instanceof Error) || e instanceof ProtocolError) throw e
      failed = e.message
      if (e instanceof OtherBuild) this.once(failed, '')
    }
    // A device lost meanwhile can reject: that is the call's failure, not the connection's end.
    const refused = await device.popErrorScope().catch((e: unknown) => ({ message: e instanceof Error ? e.message : String(e) }))
    failed ??= refused?.message
    if (failed === undefined) return VK.success
    this.once(failed)
    return VK.initFailed
  }

  private record (op: number, r: Reader): void | Uint32Array | Promise<void | Uint32Array> {
    switch (op) {
      // A frame's records: none waits.
      case OP.submit: return this.ready().queue.submit(r)
      // A program that goes on presenting must not run ahead of the screen.
      case OP.present: {
        this.ready().swapchains.present(r)
        return this.options.frames.room?.(this.options.conn)?.then(() => undefined)
      }
      case OP.writeSet: return this.objects.writeSet(r)
      default: return this.other(op, r)
    }
  }

  private async other (op: number, r: Reader): Promise<Uint32Array | undefined> {
    const answer = (status: number): Uint32Array => new Uint32Array([status >>> 0])
    switch (op) {
      // A driver with two physical devices asks again for the second, and names the one it makes a device of.
      case OP.hello: {
        const index = r.left > 0 ? r.u32() : 0
        const { cards } = await this.chosen()
        const card = cards[index]
        return hello(card?.adapter, cards.length, card?.discrete ?? false)
      }
      case OP.device: {
        const id = r.left > 0 ? r.u32() : 0
        return answer(await this.open(id, r.left > 0 ? r.u32() : 0))
      }
      case OP.ping: return answer(VK.success)
      case OP.destroy: {
        const id = r.u32()
        this.devices.delete(id)
        this.objects.destroy(id)
        this.made.delete(id)
        this.state?.swapchains.destroy(id)
        return
      }
      case OP.buffer: return void this.objects.buffer(r)
      case OP.image: return void this.objects.image(r)
      case OP.view: return void this.objects.view(r)
      case OP.bufferView: return void this.objects.bufferView(r)
      case OP.queryPool: return void this.objects.queryPool(r)
      case OP.sampler: return void this.objects.sampler(r)
      case OP.setLayout: return void this.objects.setLayout(r)
      case OP.pipelineLayout: return void this.objects.pipelineLayout(r)
      case OP.set: return void this.objects.set(r)
      case OP.shader: {
        const [id, address, words] = r.list(3) as [number, number, number]
        if (words > 1 << 20) fail('a shader of more than 4 MiB')
        this.objects.charge(id, words * 4)
        this.objects.shaders.add(id, this.memory.words(address, words))
        return answer(VK.success)
      }
      case OP.graphicsPipeline:
      case OP.computePipeline: {
        const id = r.u32()
        const { pipelines } = this.ready()
        // A bound of the display's own: a program is told there is no more, and keeps its connection.
        if (this.made.size >= MAX_PIPELINES) {
          this.once(`more than ${MAX_PIPELINES} pipelines at once: no more are made`)
          return new Uint32Array([VK.outOfDeviceMemory >>> 0, 0])
        }
        let stores: number[] = []
        const status = await this.attempt(async () => {
          const made = op === OP.computePipeline ? await pipelines.compute(r) : await pipelines.graphics(r)
          this.made.set(id, made)
          stores = made.stores
        })
        // The status, then what its shaders write; a long list is only counted, and the driver takes all to be written.
        return new Uint32Array([status >>> 0, stores.length, ...stores.slice(0, 32)])
      }
      case OP.swapchain: return answer(this.ready().swapchains.create(r))
      default: return fail(`record ${op}`)
    }
  }
}
