// measure.mjs <program.wasm> [the arguments of tests/run/open.mjs]: the same run, then the browser's processor time over
// three seconds with nothing asked of the program, in percent of one core, and the time of the first window.
import { open } from '../run/open.mjs'
import { readCli } from '../run/lib/cli.mjs'

const run = readCli('measure.mjs <program.wasm> [options of open.mjs]')
const result = await open({ ...run, measure: true }, { screencast: false })
process.stdout.write(result.output)
process.stdout.write(`first window ${result.firstWindowMs} ms, processor ${result.idleCpu} % of a core, ${result.error ?? 'no error'}\n`)
