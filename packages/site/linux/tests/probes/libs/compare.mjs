// compare.mjs <linux.txt> <what the runner printed> [its out folder]: `ok <id>` or `not ok <id>` for each "<id> <value>" line
// the Linux run printed; the tab's lines are looked for in the runner's output and in the logs it left.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const [linux, tab, folder] = process.argv.slice(2)
let text = readFileSync(tab, 'utf8')
if (folder && existsSync(folder)) for (const f of readdirSync(folder, { recursive: true })) if (/\.(txt|log|json)$/.test(f) && statSync(join(folder, f)).isFile()) text += '\n' + readFileSync(join(folder, f), 'utf8')
const got = new Map()
for (const line of text.split('\n')) {
  const m = /([a-z0-9]+(?:\.[\w+,-]+)+) (.*)$/.exec(line.replace(/\\n/g, '\n'))
  if (m && !got.has(m[1])) got.set(m[1], m[2].trimEnd())
}
for (const line of readFileSync(linux, 'utf8').split('\n')) {
  const at = line.indexOf(' ')
  if (at < 0 || !line.slice(0, at).includes('.')) continue
  const id = line.slice(0, at), want = line.slice(at + 1).trimEnd(), have = got.get(id)
  console.log(have === want ? `ok ${id}` : `not ok ${id} linux: ${want.slice(0, 100)} | tab: ${have?.slice(0, 100) ?? 'nothing'}`)
}
