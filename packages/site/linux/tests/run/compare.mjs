// compare.mjs <expected.png> <got.png> [--diff out.png] [--tolerance 24] [--blob 40]
// Whether two pictures show the same. A pixel differs when no pixel within one of it on the other side is like it, so glyph
// edges and rounding pass. Differing pixels that touch make a blob: a missing widget or word is a large one. A second, finer
// pass finds faint things over a large area. Ends with 0 for the same, 1 for different.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { decodePng, encodePng } from './lib/png.mjs'

const FAINT = { tolerance: 5, blob: 600 }
// Marked pixels this far apart belong to one blob, so that the letters of a missing word count together.
const REACH = 4

/** One bit a pixel of `a`: no pixel of `b` within one of it is within `tolerance` in every channel. */
function unmatched (a, b, tolerance, marks) {
  const { width, height, data } = a
  const near = (i, j) => Math.abs(data[i] - b.data[j]) <= tolerance && Math.abs(data[i + 1] - b.data[j + 1]) <= tolerance && Math.abs(data[i + 2] - b.data[j + 2]) <= tolerance
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (near(i, i)) continue
      let found = false
      for (let dy = -1; dy <= 1 && !found; dy++) {
        for (let dx = -1; dx <= 1 && !found; dx++) {
          const u = x + dx; const v = y + dy
          found = u >= 0 && v >= 0 && u < width && v < height && near(i, (v * width + u) * 4)
        }
      }
      if (!found) marks[y * width + x] = 1
    }
  }
}

/** The sets of marked pixels that lie near each other, largest first, each with its size and the box it lies in. */
function blobs (marks, width) {
  const seen = new Uint8Array(marks.length)
  const found = []
  for (let start = 0; start < marks.length; start++) {
    if (marks[start] === 0 || seen[start] === 1) continue
    const box = { size: 0, left: width, top: Infinity, right: 0, bottom: 0 }
    const todo = [start]
    seen[start] = 1
    while (todo.length > 0) {
      const at = todo.pop()
      const x = at % width; const y = (at - x) / width
      box.size++
      box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y)
      for (let v = Math.max(0, y - REACH); v <= y + REACH && v * width < marks.length; v++) {
        for (let next = v * width + Math.max(0, x - REACH); next <= v * width + Math.min(width - 1, x + REACH); next++) {
          if (marks[next] === 1 && seen[next] === 0) { seen[next] = 1; todo.push(next) }
        }
      }
    }
    found.push(box)
  }
  return found.sort((a, b) => b.size - a.size)
}

export function compare (expected, got, { tolerance = 24, blob = 40 } = {}) {
  if (expected.width !== got.width || expected.height !== got.height) return { same: false, why: `sizes differ: ${expected.width}x${expected.height} and ${got.width}x${got.height}`, pixels: 0, blobs: [] }
  const judge = (limit) => {
    const marks = new Uint8Array(expected.width * expected.height)
    unmatched(expected, got, limit.tolerance, marks)
    unmatched(got, expected, limit.tolerance, marks)
    return { marks, large: blobs(marks, expected.width).filter((found) => found.size >= limit.blob) }
  }
  let pass = judge({ tolerance, blob })
  if (pass.large.length === 0) pass = judge(FAINT)
  const pixels = pass.marks.reduce((sum, mark) => sum + mark, 0)
  const largest = pass.large[0]
  const why = largest === undefined ? '' : `${pass.large.length} areas differ, the largest ${largest.size} pixels at ${largest.left},${largest.top} to ${largest.right},${largest.bottom}`
  return { same: largest === undefined, why, pixels, blobs: pass.large.slice(0, 20), marks: pass.marks }
}

export function compareFiles (expected, got, options = {}) {
  const a = decodePng(readFileSync(expected)); const b = decodePng(readFileSync(got))
  const result = compare(a, b, options)
  if (options.diff !== undefined && !result.same && result.marks !== undefined) {
    const data = b.data.slice()
    result.marks.forEach((mark, i) => { if (mark === 1) data.set([255, 0, 255, 255], i * 4) })
    writeFileSync(options.diff, encodePng({ width: b.width, height: b.height, data }))
  }
  delete result.marks
  return result
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { diff: { type: 'string' }, tolerance: { type: 'string', default: '24' }, blob: { type: 'string', default: '40' } } })
  if (positionals.length !== 2) { process.stderr.write('usage: compare.mjs <expected.png> <got.png> [--diff out.png] [--tolerance n] [--blob n]\n'); process.exit(64) }
  const result = compareFiles(positionals[0], positionals[1], { diff: values.diff, tolerance: Number(values.tolerance), blob: Number(values.blob) })
  process.stdout.write(`${result.same ? 'SAME' : `DIFFERENT ${result.why}`}\n`)
  process.exit(result.same ? 0 : 1)
}
