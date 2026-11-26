import { describe, expect, it } from 'vitest'
import { withoutKey } from '../src/bundle/json-text.ts'

describe('withoutKey', () => {
  it('takes a member from the start, the middle and the end, with the comma and the blanks that joined it, and no other byte', () => {
    expect(withoutKey('{\n  "$schema": "x",\n  "a": 1,\n  "b": [ 1,  2 ]\n}\n', '$schema')).toBe('{\n  "a": 1,\n  "b": [ 1,  2 ]\n}\n')
    expect(withoutKey('{ "a": 1,  "$schema": "x" ,"b": 2 }', '$schema')).toBe('{ "a": 1,  "b": 2 }')
    expect(withoutKey('{\n  "a": 1,\n  "$schema": "x"\n}\n', '$schema')).toBe('{\n  "a": 1\n}\n')
  })

  it('leaves a valid, empty object when it was the only member', () => {
    const left = withoutKey('{ "$schema": "x" }', '$schema')
    expect(JSON.parse(left)).toEqual({})
  })

  it('returns the text as it is when no member has the name, and never looks inside a nested object', () => {
    const text = '{\n  "a": { "$schema": 1 },\n  "b": "$schema"\n}\n'
    expect(withoutKey(text, '$schema')).toBe(text)
  })

  it('takes every member of that name, and one whose name is spelled with an escape', () => {
    expect(withoutKey('{"$schema": 1, "a": 2, "$schema": 3}', '$schema')).toBe('{"a": 2}')
    expect(withoutKey('{"\\u0024schema": 1, "a": 2}', '$schema')).toBe('{"a": 2}')
  })

  it('keeps a value that holds braces, quotes and the name itself in a string', () => {
    const text = '{"$schema": "a,}\\"{", "note": "\\"$schema\\": 1, {"}'
    expect(JSON.parse(withoutKey(text, '$schema'))).toEqual({ note: '"$schema": 1, {' })
  })
})
