// run.mjs <linux output> <tab output>: each "CHK <id> <value>" line of a probe, judged beside the same probe on Linux.
import { readFileSync } from 'node:fs'

const checks = (file) => {
  const found = new Map()
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^CHK (\S+) ?(.*)$/.exec(line)
    if (match !== null) found.set(match[1], [...(found.get(match[1]) ?? []), match[2]])
  }
  return found
}
const [linux, tab] = process.argv.slice(2).map(checks)
for (const [id, seen] of linux) {
  const ours = tab.get(id)
  console.log(String(ours) === String(seen) ? `ok ${id}` : `not ok ${id} Linux: ${seen} | tab: ${ours ?? 'nothing'}`)
}
