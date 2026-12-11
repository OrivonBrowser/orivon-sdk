// Where a value of a JSON text is: the line each value starts on, by its path of keys and indexes.
import { describe, expect, it } from 'vitest'
import { valueLines } from '../src/json-position.ts'

describe('valueLines', () => {
  it('gives the line each value starts on, by its keys and its indexes', () => {
    const lineOf = valueLines('{\n  "a": { "b": [\n    1,\n    "two"\n  ] },\n  "c\\"d": true\n}\n')
    expect([[], ['a'], ['a', 'b'], ['a', 'b', 0], ['a', 'b', 1], ['c"d']].map((path) => lineOf(path))).toEqual([1, 2, 2, 3, 4, 6])
    expect(lineOf(['a', 'x'])).toBeUndefined()
  })

  it('gives no line for a text that is not JSON', () => {
    expect(valueLines('{\n  "a": 1,\n}')(['a'])).toBeUndefined()
  })
})
