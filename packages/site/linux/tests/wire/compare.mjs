// Compares the requests a client made against Weston and against this server: `node compare.mjs <folder>`.
// Object ids, serials, registry names and times are left out; how often a frame was drawn is too.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.argv[2] ?? '.'
const line = /^\[\s*[\d.]+\]\s+(?:\{[^}]*\}\s+)?(-> )?([a-z_0-9]+)[@#](\d+)\.(\w+)\((.*)\)$/

export function read (file) {
  const requests = [], events = [], errors = []
  for (const text of readFileSync(file, 'utf8').split('\n')) {
    const found = line.exec(text)
    if (found === null) {
      if (/error/i.test(text) && !/_error/.test(text)) errors.push(text)
      continue
    }
    const [, out, iface, , name, args] = found
    if (iface === 'wl_display' && name === 'error') errors.push(text)
    let shown = args.replace(/([a-z_0-9]+)[@#]\d+/g, '$1').replace(/new id (\[unknown\]|[a-z_0-9]+)[@#]\d+/g, 'new')
    if (name === 'bind') shown = shown.split(', ').slice(1, 3).join(', ')
    if (name === 'ack_configure' || name === 'pong') shown = 'serial'
    ;(out === undefined ? events : requests).push(`${iface}.${name}(${shown})`)
  }
  return { requests, events, errors }
}

/**
 * The requests of a window's set-up, up to its first buffer: names only, since the two compositors
 * choose different sizes. Left out: binds (the globals come in another order) and what needs a seat,
 * which Weston's headless backend has not.
 */
function setUp (requests) {
  const out = []
  for (const r of requests) {
    if (/^(wl_registry|wl_seat|wl_pointer|wl_keyboard|wl_touch|wl_data|zwp_|wp_cursor)/.test(r)) continue
    const name = r.slice(0, r.indexOf('('))
    out.push(name)
    if (name === 'wl_surface.attach') break
  }
  return out
}

let red = 0
for (const file of readdirSync(folder).filter(f => f.endsWith('.ours.log')).sort()) {
  const name = file.slice(0, -'.ours.log'.length)
  const ours = read(join(folder, file)), ref = read(join(folder, `${name}.ref.log`))
  const a = setUp(ref.requests), b = setUp(ours.requests)
  let same = 0
  while (same < a.length && a[same] === b[same]) same++
  const commits = l => l.requests.filter(r => r.startsWith('wl_surface.commit')).length
  const status = f => readFileSync(join(folder, `${name}.${f}.status`), 'utf8').trim()
  const host = readFileSync(join(folder, `${name}.host`), 'utf8')
  const faults = /"faults":\[\]/.test(host) ? 0 : 1
  // A server that never came to draw what the client committed proves nothing.
  const undrawn = commits(ref) > 0 && /"uploads":0\b/.test(host)
  const bad = ours.errors.length > ref.errors.length || faults > 0 || undrawn || commits(ref) === 0 || status('ref') !== status('ours')
  if (bad) red++
  console.log(`${bad ? 'RED ' : 'ok  '} ${name}: end ${status('ref')}/${status('ours')}, commits ${commits(ref)}/${commits(ours)}, set-up requests alike ${same} of ${a.length}/${b.length}`)
  if (same < a.length || same < b.length) console.log(`     at ${same}: weston ${a[same] ?? '(end)'} | ours ${b[same] ?? '(end)'}`)
  if (ours.errors.length > 0) console.log(`     ${ours.errors[0]}`)
  if (undrawn) console.log('     nothing of it was ever read')
  if (faults > 0) console.log(`     ${host.split('\n').find(l => l.startsWith('{'))?.slice(0, 300) ?? host.slice(-600)}`)
}
// No client judged is not a pass.
process.exit(red === 0 && readdirSync(folder).some(f => f.endsWith('.ours.log')) ? 0 : 1)
