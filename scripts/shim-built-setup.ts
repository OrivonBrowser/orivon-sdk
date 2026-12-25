// Says, where a test run ends, that the shim in reach is not built. The specs that need its `dist/` skip themselves, so
// without this line such a run reads as green. Under `CI=true` it also fails the run.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { SHIM_ROOT_VARIABLE, shimRoot } from '../packages/sdk/src/shim-location.ts'

export default function setup (): () => void {
  return () => {
    const shim = shimRoot()
    if (existsSync(join(shim, 'dist', 'aliases.json'))) return
    console.log(`\nThe shim at ${shim} has no dist/: the specs that need its built files were skipped, not passed. Set ${SHIM_ROOT_VARIABLE} to a built shim.`)
    if (process.env['CI'] === 'true') process.exitCode = 1
  }
}
