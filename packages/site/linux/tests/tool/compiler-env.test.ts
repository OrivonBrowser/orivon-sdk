import { describe, expect, test } from 'vitest'
import { compilerEnv } from '../../tool/kit.js'

describe('what the compiler is told besides the project\'s own flags', () => {
  test('makes no tail call of its own, which would hand on a struct from a frame that is gone', () => {
    expect(compilerEnv({})).toEqual({ CCC_OVERRIDE_OPTIONS: '# +-fno-optimize-sibling-calls' })
  })

  test('keeps what the developer put in the same variable, and adds itself once', () => {
    const told = compilerEnv({ CCC_OVERRIDE_OPTIONS: '# x-Werror' })
    expect(told).toEqual({ CCC_OVERRIDE_OPTIONS: '# x-Werror +-fno-optimize-sibling-calls' })
    expect(compilerEnv(told)).toEqual(told)
  })
})
