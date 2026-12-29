// xwd2png.mjs <in.xwd> <out.png>: a screen dump of 32-bit pixels as a PNG, for tests/run/compare.mjs.
import { readFileSync, writeFileSync } from 'node:fs'
import { encodePng } from '../run/lib/png.mjs'

const [from, to] = process.argv.slice(2)
const data = readFileSync(from)
const word = (at) => data.readUInt32BE(at * 4)
const [size, width, height, line, colors] = [word(0), word(4), word(5), word(12), word(19)]
const out = new Uint8Array(width * height * 4)
for (let y = 0; y < height; y++) {
  const row = size + colors * 12 + y * line
  for (let x = 0; x < width; x++) out.set([data[row + x * 4 + 2], data[row + x * 4 + 1], data[row + x * 4], 255], (y * width + x) * 4)
}
writeFileSync(to, encodePng({ width, height, data: out }))
