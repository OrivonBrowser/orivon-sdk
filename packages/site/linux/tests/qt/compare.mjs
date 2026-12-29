// compare.mjs <a.ppm> <b.ppm>: how many pixels of two binary PPM pictures differ, and by how much at most.
import { readFileSync } from 'node:fs'

function read (path) {
  const bytes = readFileSync(path)
  const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(bytes.subarray(0, 64).toString('latin1'))
  if (!header) throw new Error(`not an 8-bit binary PPM: ${path}`)
  const width = Number(header[1])
  const height = Number(header[2])
  const pixels = bytes.subarray(header[0].length)
  if (pixels.length !== width * height * 3) throw new Error(`cut short: ${path}`)
  return { width, height, pixels }
}

const [a, b] = process.argv.slice(2).map(read)
if (a.width !== b.width || a.height !== b.height) {
  console.log(`DIFFER size ${a.width}x${a.height} and ${b.width}x${b.height}`)
  process.exit(1)
}
let differing = 0
let largest = 0
for (let at = 0; at < a.pixels.length; at += 3) {
  const d = Math.max(Math.abs(a.pixels[at] - b.pixels[at]), Math.abs(a.pixels[at + 1] - b.pixels[at + 1]), Math.abs(a.pixels[at + 2] - b.pixels[at + 2]))
  if (d > 0) differing++
  if (d > largest) largest = d
}
console.log(`${differing === 0 ? 'SAME' : 'DIFFER'} ${a.width}x${a.height}: ${differing} of ${a.width * a.height} pixels differ, by ${largest} at most`)
process.exit(differing === 0 ? 0 : 1)
