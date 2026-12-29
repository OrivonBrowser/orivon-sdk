// verdict.mjs <out folder of open.mjs or linux.sh> [--ended]: ends with 0 only when the run left its result, had no error,
// took at least one picture, every picture has something drawn in it, and the program was still running (with --ended: had
// ended with code 0). A program that died leaves the page's line about its end, which is not a window.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { drawn } from './open.mjs'

/** Why the run in `folder` did not pass, or undefined. */
export function fault (folder, { ended = false } = {}) {
  const at = join(folder, 'result.json')
  if (!existsSync(at)) return 'the run left no result'
  const result = JSON.parse(readFileSync(at, 'utf8'))
  if (result.error !== null) return result.error
  if (!ended && result.exit !== null) return `the program ended (${result.exit.code ?? result.exit.signal}) before the pictures were judged`
  if (ended && result.exit?.code !== 0) return `the program did not end with 0 (${JSON.stringify(result.exit)})`
  if (result.shots.length === 0) return ended ? undefined : 'no picture was taken'
  if (result.after?.length > 0) return `the picture ${result.after[0]} was taken after the program had ended`
  for (const shot of result.shots) {
    const file = join(folder, `${shot}.png`)
    if (!existsSync(file)) return `the picture ${shot} is missing`
    if (!drawn(readFileSync(file))) return `the picture ${shot} has nothing drawn in it`
  }
  return undefined
}

if (process.argv[1]?.endsWith('verdict.mjs')) {
  const [folder, flag] = process.argv.slice(2)
  if (folder === undefined) { process.stderr.write('usage: verdict.mjs <out folder> [--ended]\n'); process.exit(64) }
  const why = fault(folder, { ended: flag === '--ended' })
  if (why !== undefined) { process.stdout.write(`FAIL ${folder}: ${why}\n`); process.exit(1) }
}
