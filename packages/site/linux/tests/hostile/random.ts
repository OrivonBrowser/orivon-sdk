// A repeatable source of the numbers a hostile program would pick.
/** The seeds of a run: `FUZZ_SEEDS` of them from `FUZZ_FIRST` on, so that a long run can be cut into parts that run side by side. */
export function seeds (fallback: number): number[] {
  const first = Number(process.env.FUZZ_FIRST ?? 1)
  return Array.from({ length: Number(process.env.FUZZ_SEEDS ?? fallback) }, (_, i) => first + i)
}

export class Random {
  private state: number
  constructor (seed: number) { this.state = (seed * 2654435761) >>> 0 || 1 }

  /** 0 up to, not with, `n`. */
  below (n: number): number {
    let x = this.state
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.state = x >>> 0
    return this.state % n
  }

  pick<T> (list: readonly T[]): T { return list[this.below(list.length)] as T }
  chance (percent: number): boolean { return this.below(100) < percent }

  /** Mostly small and plausible, sometimes an edge of the type. */
  word (): number {
    if (this.chance(70)) return this.below(this.pick([2, 8, 65, 1025]))
    return this.pick([0, 1, 0x7fffffff, 0x80000000, 0xffffffff, 0xfffffffd, 0xff000000, 65536, 16384, 16385, this.below(0x7fffffff)])
  }
}
