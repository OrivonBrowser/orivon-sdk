// The one output, which is the canvas: wl_output, xdg-output, the preferred fractional scale and
// presentation feedback.
import type { Client } from './client.js'
import { type WlOutputRequests, wlOutputSend } from './gen/core.js'
import { type ZxdgOutputManagerV1Requests, type ZxdgOutputV1Requests, zxdgOutputV1Send } from './gen/shell.js'
import {
  type WpFractionalScaleManagerV1Requests, type WpFractionalScaleV1Requests, type WpPresentationRequests,
  wpFractionalScaleManagerV1Error, wpFractionalScaleV1Send, wpPresentationFeedbackSend, wpPresentationSend,
} from './gen/surface.js'
import { type Resource, dataOf } from './object.js'
import { Surface } from './surface.js'

export class Output {
  width = 800
  height = 600
  scale = 1
  private readonly objects: Resource[] = []
  private readonly logical: Resource[] = []
  private frames = 0
  private last = 0
  private refresh = 16666667

  bind (resource: Resource): void {
    this.objects.push(resource)
    resource.implement<WlOutputRequests>({ release: () => {} }, this)
    resource.onDestroy(() => { this.objects.splice(this.objects.indexOf(resource), 1) })
    this.describe(resource)
  }

  resourcesOf (client: Client): Resource[] { return this.objects.filter(o => o.client === client) }

  private describe (resource: Resource): void {
    const width = Math.round(this.width * this.scale), height = Math.round(this.height * this.scale)
    // Millimetres as at 96 dots per inch of the page.
    wlOutputSend.geometry(resource, 0, 0, Math.round(this.width * 0.2646), Math.round(this.height * 0.2646), 0, 'Orivon', 'canvas', 0)
    wlOutputSend.mode(resource, 3, width, height, 60000)
    wlOutputSend.scale(resource, Math.ceil(this.scale))
    wlOutputSend.name(resource, 'CANVAS-1')
    wlOutputSend.description(resource, 'The page')
    wlOutputSend.done(resource)
  }

  private describeLogical (resource: Resource): void {
    zxdgOutputV1Send.logicalPosition(resource, 0, 0)
    zxdgOutputV1Send.logicalSize(resource, this.width, this.height)
  }

  resize (width: number, height: number, scale: number): void {
    Object.assign(this, { width: Math.round(width), height: Math.round(height), scale })
    for (const resource of this.logical) {
      this.describeLogical(resource)
      // Before version 3 the change ends with its own done; since then with the wl_output's.
      if (resource.version < 3) zxdgOutputV1Send.done(resource)
    }
    for (const resource of this.objects) this.describe(resource)
  }

  manager (resource: Resource): void {
    resource.implement<ZxdgOutputManagerV1Requests>({
      destroy: () => {},
      getXdgOutput: (id, output) => {
        id.implement<ZxdgOutputV1Requests>({ destroy: () => {} })
        this.logical.push(id)
        id.onDestroy(() => { this.logical.splice(this.logical.indexOf(id), 1) })
        this.describeLogical(id)
        zxdgOutputV1Send.name(id, 'CANVAS-1')
        zxdgOutputV1Send.description(id, 'The page')
        // Since version 3 the wl_output's done ends the description.
        if (id.version >= 3) wlOutputSend.done(output)
        else zxdgOutputV1Send.done(id)
      },
    })
  }

  presentation (resource: Resource): void {
    resource.implement<WpPresentationRequests>({
      destroy: () => {},
      feedback: (target, callback) => {
        callback.implement({})
        const surface = dataOf(target, Surface)
        surface.pending.feedbacks.push(callback)
        if (surface.pending.feedbacks.length > 64) throw resource.error(0, 'too many feedback requests')
      },
    })
    // CLOCK_MONOTONIC.
    wpPresentationSend.clockId(resource, 1)
  }

  /** The time of the frame that is being reported, to measure the refresh. */
  tick (time: number): void {
    const step = (time - this.last) * 1e6
    if (step > 2e6 && step < 40e6) this.refresh = Math.round(step)
    this.last = time
    this.frames++
  }

  presented (feedback: Resource, time: number): void {
    for (const output of this.resourcesOf(feedback.client)) wpPresentationFeedbackSend.syncOutput(feedback, output)
    // The frame's time counts from this Worker's start; a program's CLOCK_MONOTONIC counts from the time origin's zero.
    const stamp = performance.timeOrigin + Math.max(time, performance.now())
    const seconds = Math.floor(stamp / 1000)
    wpPresentationFeedbackSend.presented(feedback, Math.floor(seconds / 2 ** 32), seconds >>> 0, Math.floor((stamp % 1000) * 1e6), this.refresh, 0, this.frames >>> 0, 1)
  }
}

export class Fractional {
  private readonly of = new Map<Surface, Resource>()

  private readonly output: Output
  constructor (output: Output) {
    this.output = output
  }

  tell (surface: Surface): void {
    const resource = this.of.get(surface)
    if (resource !== undefined) wpFractionalScaleV1Send.preferredScale(resource, Math.round(this.output.scale * 120))
  }

  manager (resource: Resource): void {
    resource.implement<WpFractionalScaleManagerV1Requests>({
      destroy: () => {},
      getFractionalScale: (id, target) => {
        const surface = dataOf(target, Surface)
        if (this.of.has(surface)) throw resource.error(wpFractionalScaleManagerV1Error.fractionalScaleExists, 'the surface has one')
        id.implement<WpFractionalScaleV1Requests>({ destroy: () => {} })
        this.of.set(surface, id)
        id.onDestroy(() => { this.of.delete(surface) })
        surface.onDestroy(() => { this.of.delete(surface) })
        this.tell(surface)
      },
    })
  }
}
