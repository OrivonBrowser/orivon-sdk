// A script of steps is checked whole before anything runs.
import { describe, expect, it } from 'vitest'
import { checkSteps } from '../lib/steps.mjs'

describe('steps', () => {
  it('takes the steps it knows', () => {
    expect(() => checkSteps([{ type: 'still' }, { type: 'click', x: 1, y: 2 }, { type: 'shot', name: 'a' }])).not.toThrow()
  })
  it.each([[{ type: 'run' }], [{ type: 'click', x: 1 }], [{ type: 'shot', name: '../a' }], [{ type: 'click', x: 1, y: 2, z: 3 }], [{ type: 'sleep', ms: 1e9 }]])('refuses %j', (step) => {
    expect(() => checkSteps([step])).toThrow()
  })
})
