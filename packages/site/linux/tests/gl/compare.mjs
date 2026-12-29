// compare.mjs <linux.txt> <tab.txt>: the lines must be equal, and the pictures within rounding of each other.
import { readFileSync } from 'node:fs'
const [a, b] = process.argv.slice(2).map(f => readFileSync(f, 'utf8').trim().split('\n'))
let failed = 0
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  const x = a[i] ?? '', y = b[i] ?? ''
  if (!x.startsWith('PICTURE ')) { if (x !== y) { failed++; console.log(`line ${i + 1}: linux ${x.slice(0, 120)} | tab ${y.slice(0, 120)}`) } continue }
  const [, name, hex] = x.split(' '), [, other, theirs] = y.split(' ')
  if (name !== other || hex.length !== theirs?.length) { failed++; console.log(`picture ${name}: missing`); continue }
  const p = Buffer.from(hex, 'hex'), q = Buffer.from(theirs, 'hex')
  let over = 0, max = 0
  for (let k = 0; k < p.length; k++) { const d = Math.abs(p[k] - q[k]); max = Math.max(max, d); if (d > 2) over++ }
  // An edge pixel may fall on either side of a line between two rasterisers.
  const ok = over <= p.length * 0.01
  if (!ok) failed++
  console.log(`picture ${name}: ${ok ? 'ok' : 'DIFFERS'}, ${over} bytes over 2, largest ${max}`)
}
console.log(failed === 0 ? `PASS ${a.length} lines` : `FAIL ${failed}`)
process.exit(failed === 0 ? 0 : 1)
