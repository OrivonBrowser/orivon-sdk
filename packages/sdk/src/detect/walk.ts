// A walk over a parsed tree that survives any depth: a minified bundle writes `a=1,b=2,...` with thousands of parts, which
// the parser reads as one node inside another, more than recursion has call stack for. A node is visited before its
// children, and children in the order they are written, as recursion through `forEachChild` visits them. The first levels
// are walked by recursion, which is the faster, and what is below them with a list of the nodes still to visit.
import type { Node } from 'typescript'

/** What a visit may answer: `skip` leaves what is below the node, `stop` ends the walk. */
export type Step = 'skip' | 'stop' | undefined

type Visit = (node: Node) => Step | void

/** How many levels are walked by recursion: few enough to leave the call stack nearly empty. */
const RECURSED = 200

/** Visits every node below `root` with a list in place of recursion; true where a visit stopped the walk. */
function listed (root: Node, visit: Visit): boolean {
  const waiting: Node[] = []
  const take = (child: Node): void => { waiting.push(child) }
  for (let node: Node | undefined = root; node !== undefined; node = waiting.pop()) {
    const step = node === root ? undefined : visit(node)
    if (step === 'stop') return true
    if (step === 'skip') continue
    const from = waiting.length
    node.forEachChild(take)
    // The first child goes on top.
    for (let low = from, high = waiting.length - 1; low < high; low += 1, high -= 1) {
      const held = waiting[low] as Node
      waiting[low] = waiting[high] as Node
      waiting[high] = held
    }
  }
  return false
}

/** Visits every node below `root`, not `root` itself. */
export function walkBelow (root: Node, visit: Visit): void {
  let depth = 0
  const down = (node: Node): true | undefined => {
    const step = visit(node)
    if (step === 'stop') return true
    if (step === 'skip') return undefined
    if (depth === RECURSED) return listed(node, visit) || undefined
    depth += 1
    const stopped = node.forEachChild(down)
    depth -= 1
    return stopped
  }
  root.forEachChild(down)
}

/** Visits `root` and every node below it. */
export function walk (root: Node, visit: Visit): void {
  if (visit(root) === undefined) walkBelow(root, visit)
}
