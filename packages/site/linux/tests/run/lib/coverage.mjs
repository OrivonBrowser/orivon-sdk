// The ids a counting build says on the console (build/coverage.js), kept apart from what the program said.
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { COVER_PREFIX } from '../../../build/coverage.js'

// Read before a runner sets or clears the variable for its own run.
const countAll = process.env.ORIVON_LINUX_COVERAGE === '1'
let runs = 0

/** A run that named no file, in a shell that counts: a file of its own, so that any script of probes is counted too. */
export function coverageFile (asked) {
  if (asked !== undefined || !countAll) return asked
  return join(process.env.ORIVON_LINUX_COVERAGE_DIR ?? join(tmpdir(), 'orivon-linux-cov'), `${process.pid}-${Date.now()}-${runs++}.cov`)
}

/** `take` is true for a line that was a count. `write` leaves the ids that ran at `file`. */
export function counter () {
  const ids = new Set()
  return {
    take (text) {
      const at = text.indexOf(COVER_PREFIX)
      if (at < 0) return false
      ids.add(Number(text.slice(at + COVER_PREFIX.length)))
      return true
    },
    write (file) {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, `${JSON.stringify({ ids: [...ids].sort((a, b) => a - b) })}\n`)
    }
  }
}
