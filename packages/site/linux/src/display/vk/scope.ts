// What the draws of one WebGPU render pass have done with their buffers. WebGPU counts the whole pass as one use of
// a buffer, so a draw that writes what was read, or reads what was written, goes into a pass of its own.

/** Levels and layers of an image: one of each where no count is given. */
export interface Range { image: object, mip: number, layer: number, mips?: number, layers?: number, aspect?: 'depth' | 'stencil' | undefined }

export function overlaps (a: Range, b: Range): boolean {
  return a.image === b.image && (a.aspect === undefined || b.aspect === undefined || a.aspect === b.aspect) &&
    a.mip < b.mip + (b.mips ?? 1) && b.mip < a.mip + (a.mips ?? 1) && a.layer < b.layer + (b.layers ?? 1) && b.layer < a.layer + (a.layers ?? 1)
}

export interface Touched { read: Iterable<GPUBuffer>, written: Iterable<GPUBuffer>, sampled?: Range[], stored?: Range[] }

export class PassScope {
  private readonly read = new Set<GPUBuffer>()
  private readonly written = new Set<GPUBuffer>()
  private readonly sampled = new Map<object, Map<string, Range>>()
  private readonly stored = new Map<object, Map<string, Range>>()

  conflicts (next: Touched): boolean {
    for (const b of next.read) if (this.written.has(b)) return true
    for (const b of next.written) if (this.read.has(b)) return true
    const met = (ranges: Range[] | undefined, held: Map<object, Map<string, Range>>): boolean => ranges?.some(r => [...held.get(r.image)?.values() ?? []].some(h => overlaps(r, h))) ?? false
    return met(next.sampled, this.stored) || met(next.stored, this.sampled)
  }

  add (next: Touched): void {
    for (const b of next.read) this.read.add(b)
    for (const b of next.written) this.written.add(b)
    const keep = (ranges: Range[] | undefined, held: Map<object, Map<string, Range>>): void => {
      for (const r of ranges ?? []) {
        let of = held.get(r.image)
        if (of === undefined) held.set(r.image, of = new Map())
        of.set(`${r.mip}.${r.mips}.${r.layer}.${r.layers}.${r.aspect}`, r)
      }
    }
    keep(next.sampled, this.sampled)
    keep(next.stored, this.stored)
  }

  clear (): void {
    this.read.clear()
    this.written.clear()
    this.sampled.clear()
    this.stored.clear()
  }
}

/** The pass again, to go on where it was ended: nothing is cleared a second time. */
export function resumed (pass: GPURenderPassDescriptor): GPURenderPassDescriptor {
  const depth = pass.depthStencilAttachment
  return {
    ...pass,
    colorAttachments: [...pass.colorAttachments].map(a => a ? { ...a, loadOp: 'load' } : a),
    ...(depth === undefined ? {} : {
      depthStencilAttachment: {
        ...depth,
        ...(depth.depthLoadOp === undefined ? {} : { depthLoadOp: 'load' }),
        ...(depth.stencilLoadOp === undefined ? {} : { stencilLoadOp: 'load' }),
      },
    }),
  }
}
