// The steps of a run, one list for both sides: the tab (open.mjs) and Linux (linux.mjs). Coordinates are in pixels of the
// output, from its top left. Keys are written as KeyboardEvent.key names, joined by "+": "a", "Enter", "Control+c".
import { readFileSync } from 'node:fs'

const num = (v) => Number.isFinite(v) && v >= 0 && v < 20000
const LONGEST = 60_000
const text = (v) => typeof v === 'string' && v.length <= 10000
const name = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(v)
const KINDS = {
  click: { x: num, y: num, button: (v) => v === undefined || [1, 2, 3].includes(v) },
  move: { x: num, y: num },
  down: { button: (v) => v === undefined || [1, 2, 3].includes(v) },
  up: { button: (v) => v === undefined || [1, 2, 3].includes(v) },
  wheel: { x: num, y: num, dy: (v) => Number.isInteger(v) && Math.abs(v) <= 100, dx: (v) => v === undefined || (Number.isInteger(v) && Math.abs(v) <= 100) },
  key: { key: text },
  keydown: { key: text },
  keyup: { key: text },
  type: { text },
  // One key of a layout that is not the US one, as the browser reports it: the physical key and what it types there.
  press: { code: text, key: text, shift: (v) => v === undefined || typeof v === 'boolean' },
  resize: { width: (v) => num(v) && v >= 1, height: (v) => num(v) && v >= 1 },
  still: { quiet: (v) => v === undefined || num(v), limit: (v) => v === undefined || num(v) },
  shot: { name },
  // Waits until something is drawn in this box, of the tab's own pixels: a word that a program writes at a place known
  // before. How long it took is kept in result.json's `took`, by the name. A tab only.
  drawn: { name, x: num, y: num, width: (v) => num(v) && v >= 1, height: (v) => num(v) && v >= 1, limit: (v) => v === undefined || (Number.isFinite(v) && v >= 0 && v <= LONGEST) },
  // Waits until the page a server in the tab answers with, which Orivon shows in a view of its own inside the tab's page, says
  // `text`. How long after the site was opened is kept in `took` by the name, the words that stood there in `answers`, and a
  // picture of that page as <name>.png: the tab's own pictures leave it out. Orivon alone.
  served: { name, text, limit: (v) => v === undefined || (Number.isFinite(v) && v >= 0 && v <= 300_000) },
  sleep: { ms: (v) => num(v) && v <= 10000 },
  // A whole suite may run before the line that says it is done.
  expect: { text, limit: (v) => v === undefined || (Number.isFinite(v) && v >= 0 && v <= 900000) },
  // A gamepad of the person's, which the tab is given in place of a real one: `connect`, `press` or `release` of a button
  // by its index in the standard mapping, `axis`, `disconnect`; `player` says which of four.
  pad: { action: (v) => ['connect', 'press', 'release', 'axis', 'disconnect'].includes(v), player: (v) => v === undefined || (Number.isInteger(v) && v >= 0 && v < 4), index: (v) => v === undefined || (Number.isInteger(v) && v >= 0 && v < 17), value: (v) => v === undefined || (Number.isFinite(v) && Math.abs(v) <= 1) },
  ended: { limit: (v) => v === undefined || num(v) },
  copy: {},
  // What the pointer looks like over the display, kept in result.json: a picture does not show it. A tab only.
  cursor: {},
  // The browser's light or dark setting changes, as when the person switches it.
  scheme: { value: (v) => ['light', 'dark'].includes(v) },
  // The program ends and the same one starts again in the same page: its files stay, as between two visits.
  restart: {},
  // The browser's clipboard is given `text`, or `html`, or the picture of a `.png` file, then Ctrl+V (`html` and
  // `png` in Orivon alone).
  paste: { text: (v) => v === undefined || text(v), html: (v) => v === undefined || text(v), png: (v) => v === undefined || text(v) },
  // Files of this computer, or text by MIME type, dragged from outside onto the page. A tab only.
  drop: { x: num, y: num, files: (v) => v === undefined || (Array.isArray(v) && v.length <= 100 && v.every(text)), data: (v) => v === undefined || Object.values(v).every(text) },
  // A tab in Orivon alone: the tab reloaded, another tab in front and back, Orivon's zoom, the tab closed.
  reload: {},
  hide: {},
  show: {},
  zoom: { to: (v) => ['in', 'out', 'reset'].includes(v) },
  close: {},
  // The browser's graphics process is killed, as a driver reset does: every WebGL context is lost and may come back.
  gpukill: {},
  // The browser's own "Save changes?" is answered yes. A headed tab on an X display (--headed under xvfb-run) only.
  allow: {}
}

export function checkSteps (steps) {
  if (!Array.isArray(steps) || steps.length > 1000) throw new Error('steps: a list of at most 1000')
  steps.forEach((step, at) => {
    const fields = KINDS[step?.type]
    if (fields === undefined) throw new Error(`step ${at}: no step of type ${String(step?.type)}`)
    for (const [field, ok] of Object.entries(fields)) if (!ok(step[field])) throw new Error(`step ${at} (${step.type}): bad ${field}`)
    for (const field of Object.keys(step)) if (field !== 'type' && !(field in fields)) throw new Error(`step ${at} (${step.type}): no field ${field}`)
  })
  return steps
}

/** With no script: wait for a picture that stays, and take it. */
export const DEFAULT_STEPS = [{ type: 'still' }, { type: 'shot', name: 'first' }]

export const readSteps = (file) => file === undefined ? DEFAULT_STEPS : checkSteps(JSON.parse(readFileSync(file, 'utf8')))
