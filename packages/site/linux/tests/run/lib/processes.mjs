// What every process started by this one uses, from /proc (Linux).
import { readFileSync, readdirSync } from 'node:fs'

const TICK_MS = 10

/** The processes below `root`, each with its processor ticks. */
function descendants (root) {
  const table = new Map()
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    try {
      const stat = readFileSync(`/proc/${entry}/stat`, 'utf8')
      // The name, in brackets, may hold anything, so the fields are counted from its end.
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
      table.set(Number(entry), { parent: Number(fields[1]), ticks: Number(fields[11]) + Number(fields[12]) })
    } catch {}
  }
  const found = new Map()
  for (const [pid, info] of table) {
    for (let at = table.get(pid)?.parent; at !== undefined && at > 0; at = table.get(at)?.parent) {
      if (at === root) { found.set(pid, info); break }
    }
  }
  return found
}

/** Milliseconds of processor time the descendants of `root` have had. */
export function processorTime (root = process.pid) {
  if (process.platform !== 'linux') return null
  let sum = 0
  for (const { ticks } of descendants(root).values()) sum += ticks
  return sum * TICK_MS
}

/** Megabytes of memory of its own that the descendants of `root` hold, shared pages divided among their holders. */
export function memory (root = process.pid) {
  if (process.platform !== 'linux') return null
  let kb = 0
  for (const pid of descendants(root).keys()) {
    try { kb += Number(/^Pss:\s+(\d+) kB/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))?.[1] ?? 0) } catch {}
  }
  return Math.round(kb / 1024)
}
