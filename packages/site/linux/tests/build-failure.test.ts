// A run of the Orivon tests keeps the first line of an error: it says how `build` ended and why.
import { describe, expect, it } from 'vitest'
import { buildFailure } from './orivon/lib/site.mjs'

const first = (error: Parameters<typeof buildFailure>[0]): string => buildFailure(error).split('\n')[0] as string

describe('a failed build of a run\'s site', () => {
  it('names the problem, not the first line the build printed', () => {
    expect(first({ status: 1, stdout: 'Permissions:\n  fs\nproblem app.wasm: is not there\n', stderr: '' })).toBe('orivon-sdk build failed (exit 1): problem app.wasm: is not there')
  })

  it('says a signal that ended it, where it said nothing', () => {
    expect(first({ signal: 'SIGKILL', stdout: '', stderr: '' })).toBe('orivon-sdk build failed (killed by SIGKILL): it said nothing')
  })
})
