import type { FakeDocument, FakeElement, World } from './gate-dom.ts'

// The page's `MutationObserver` and `IntersectionObserver` for the fake page: each records what it watches in the world, and the test
// says when the browser delivers what changed (`Page.mutations`, `Page.intersect`).

export function observerOf (world: World, kind: 'mutation' | 'intersection') {
  return class {
    private readonly record: World['observers'][number]
    constructor (callback: (...args: unknown[]) => void) {
      this.record = { kind, callback, targets: [] }
      world.observers.push(this.record)
    }
    observe (target: FakeElement | FakeDocument, init?: { childList?: boolean }): void {
      this.record.targets = [...this.record.targets.filter((one) => one.target !== target), { target, childList: init?.childList === true }]
    }
    disconnect (): void { this.record.targets = [] }
  }
}
