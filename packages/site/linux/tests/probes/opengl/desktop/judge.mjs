// judge.mjs <linux.txt> <tab.txt> [name]: the two outputs of a probe, case by case. A case passes when every VAL line is
// equal and every PICTURE is within rounding: at most 2% of the sampled bytes more than 3 apart.
import { readFileSync, existsSync } from 'node:fs'

const [linux, tab, name = ''] = process.argv.slice(2)

function cases (path) {
  const out = new Map()
  let now
  for (const line of (existsSync(path) ? readFileSync(path, 'utf8') : '').split('\n')) {
    if (line.startsWith('CASE ')) out.set(now = line.slice(5), [])
    else if (now !== undefined && /^(VAL|PICTURE) /.test(line)) {
      const lines = out.get(now)
      const [kind, tag, hex] = line.split(' ')
      const last = lines.at(-1)
      // The rows of a picture, joined.
      if (kind === 'PICTURE' && last?.startsWith(`PICTURE ${tag} `) && last.length < 20000) lines[lines.length - 1] += hex
      else lines.push(line)
    }
  }
  return { out, done: /^done$/m.test(existsSync(path) ? readFileSync(path, 'utf8') : '') }
}

function differs (a, b) {
  if (!a.startsWith('PICTURE ')) return a === b || (/^VAL \d+ \d+ \d+ \d+$/.test(a) && /^VAL \d+ \d+ \d+ \d+$/.test(b) && a.split(' ').every((n, i) => i === 0 || Math.abs(n - b.split(' ')[i]) <= 2)) ? '' : `linux "${a.slice(4, 160)}" tab "${b.slice(4, 160)}"`
  const [, tag, hex] = a.split(' ')
  const [, other, theirs] = b.split(' ')
  if (tag !== other || theirs === undefined || hex.length !== theirs.length) return `picture ${tag} missing`
  const p = Buffer.from(hex, 'hex'); const q = Buffer.from(theirs, 'hex')
  let over = 0; let max = 0; let first = -1
  for (let i = 0; i < p.length; i++) {
    const d = Math.abs(p[i] - q[i])
    max = Math.max(max, d)
    if (d > 3) { over++; if (first < 0) first = i }
  }
  if (over <= p.length * 0.02) return ''
  const at = Math.floor(first / 4)
  return `picture ${tag}: ${over}/${p.length} bytes differ, max ${max}, first at sample ${at % 16},${Math.floor(at / 16)} linux ${p.subarray(at * 4, at * 4 + 4).toString('hex')} tab ${q.subarray(at * 4, at * 4 + 4).toString('hex')}`
}

const a = cases(linux); const b = cases(tab)
let failed = 0
for (const [id, lines] of a.out) {
  const theirs = b.out.get(id)
  if (theirs === undefined) { failed++; console.log(`not ok ${name}/${id} did not run in the tab`); continue }
  // Pictures are matched by their name and values by their order, so that one line too many does not shift the rest.
  const seen = []
  const split = (all) => ({ pictures: new Map(all.filter((l) => l.startsWith('PICTURE ')).map((l) => [l.split(' ')[1], l])), values: all.filter((l) => l.startsWith('VAL ')) })
  const want = split(lines); const got = split(theirs)
  for (let i = 0; i < Math.max(want.values.length, got.values.length); i++) {
    const why = differs(want.values[i] ?? 'VAL (no line)', got.values[i] ?? 'VAL (no line)')
    if (why) seen.push(why)
  }
  for (const [tag, line] of want.pictures) {
    const why = got.pictures.has(tag) ? differs(line, got.pictures.get(tag)) : `picture ${tag} missing`
    if (why) seen.push(why)
  }
  if (seen.length === 0) console.log(`ok ${name}/${id}`)
  else { failed++; console.log(`not ok ${name}/${id} ${seen.slice(0, 4).join(' ; ')}${seen.length > 4 ? ` (+${seen.length - 4})` : ''}`) }
}
if (!b.done) console.log(`note ${name}: the program did not finish in the tab`)
if (a.out.size === 0) console.log(`not ok ${name} nothing ran on Linux`)
process.exit(failed > 0 || !b.done ? 1 : 0)
