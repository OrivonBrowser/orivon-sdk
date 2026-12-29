// live.mjs <run.json> <folder>: one program kept running in Orivon and driven by hand. <run.json> is one entry of open.mjs's
// --many list; steps are appended to <folder>/in, one JSON step a line ({"type":"quit"} ends), and <folder>/done holds the
// number of lines taken. With no new line the run sleeps a step at a time, so the program goes on.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { headless } from '../../../orivon/lib/headless.mjs'
import { openInOrivon } from '../../../orivon/open.mjs'

await headless(import.meta.url)
const [, , spec, folder] = process.argv
const out = resolve(folder)
mkdirSync(out, { recursive: true })
const inbox = join(out, 'in')
appendFileSync(inbox, '')

class Live extends Array {
  static get [Symbol.species] () { return Array }
  * [Symbol.iterator] () {
    let taken = 0
    for (;;) {
      const lines = readFileSync(inbox, 'utf8').split('\n').slice(0, -1)
      if (lines.length === taken) { yield { type: 'sleep', ms: 150 }; continue }
      while (taken < lines.length) {
        let step
        try { step = JSON.parse(lines[taken]) } catch { step = { type: 'sleep', ms: 1 } }
        if (step.type === 'quit') { writeFileSync(join(out, 'done'), String(taken + 1)); return }
        yield step
        taken++
        writeFileSync(join(out, 'done'), String(taken))
      }
    }
  }
}

const entry = JSON.parse(readFileSync(spec, 'utf8'))
const size = /^(\d+)x(\d+)$/.exec(entry.size ?? '800x600')
const run = { answer: 'allow', flag: [], program: resolve(entry.program), files: entry.files === undefined ? undefined : resolve(entry.files), args: entry.args ?? [], env: entry.env ?? {}, width: Number(size[1]), height: Number(size[2]), limit: Number(entry.timeout) || 3600, out, steps: new Live() }
const [result] = await openInOrivon([run], {})
process.stderr.write(`${JSON.stringify({ exit: result.exit, error: result.error, seconds: result.seconds })}\n`)
process.exit(result.error === null ? 0 : 1)
