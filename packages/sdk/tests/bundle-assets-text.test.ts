import { describe, expect, it } from 'vitest'
import { withAssets } from '../src/bundle/assets-text.ts'

const ASSETS = ['a.js', 'b/c.css']

describe('withAssets', () => {
  it('adds the member right after entry, as one entry a line in a document written over several lines', () => {
    const text = '{\n  "id": "x",\n  "entry": "index.html",\n  "capabilities": {}\n}\n'
    expect(withAssets(text, ASSETS)).toBe('{\n  "id": "x",\n  "entry": "index.html",\n  "assets": [\n    "a.js",\n    "b/c.css"\n  ],\n  "capabilities": {}\n}\n')
  })

  it('adds it on one line in a document written on one line, keeping its colon style', () => {
    expect(withAssets('{"entry":"i.html","id":"x"}', ASSETS)).toBe('{"entry":"i.html","assets":["a.js", "b/c.css"],"id":"x"}')
    expect(withAssets('{"entry": "i.html"}', ASSETS)).toBe('{"entry": "i.html","assets": ["a.js", "b/c.css"]}')
  })

  it('uses the indentation of the document, tabs and four spaces alike', () => {
    expect(withAssets('{\n\t"entry": "i.html"\n}', ['a.js'])).toBe('{\n\t"entry": "i.html",\n\t"assets": [\n\t\t"a.js"\n\t]\n}')
    expect(withAssets('{\n    "entry": "i.html",\n    "id": "x"\n}\n', ['a.js'])).toBe('{\n    "entry": "i.html",\n    "assets": [\n        "a.js"\n    ],\n    "id": "x"\n}\n')
  })

  it('replaces an array where it stands and in the style it is written in, touching no other byte', () => {
    const inline = '{\n  "entry": "i.html",\n  "assets": ["old.js"],\n  "icons": ["x",  "y"],\n  "id": "x"\n}\n'
    expect(withAssets(inline, ASSETS)).toBe('{\n  "entry": "i.html",\n  "assets": ["a.js", "b/c.css"],\n  "icons": ["x",  "y"],\n  "id": "x"\n}\n')
    const lines = '{\n  "id": "x",\n  "assets": [\n    "old.js"\n  ],\n  "entry": "i.html"\n}\n'
    expect(withAssets(lines, ASSETS)).toBe('{\n  "id": "x",\n  "assets": [\n    "a.js",\n    "b/c.css"\n  ],\n  "entry": "i.html"\n}\n')
  })

  it('returns the text itself when the array holds exactly these entries, whatever its spacing', () => {
    const text = '{"entry":"i.html","assets":[ "a.js","b/c.css" ]}'
    expect(withAssets(text, ASSETS)).toBe(text)
  })

  it('rewrites an array with the same entries in another order, and a value that is no array', () => {
    expect(withAssets('{"assets":["b/c.css","a.js"],"entry":"i"}', ASSETS)).toBe('{"assets":["a.js", "b/c.css"],"entry":"i"}')
    expect(withAssets('{"assets":"a.js","entry":"i"}', ASSETS)).toBe('{"assets":["a.js", "b/c.css"],"entry":"i"}')
  })

  it('removes the member when there is nothing to list, from the middle, the end and the start', () => {
    expect(withAssets('{\n  "id": "x",\n  "assets": ["a"],\n  "entry": "i"\n}\n', [])).toBe('{\n  "id": "x",\n  "entry": "i"\n}\n')
    expect(withAssets('{\n  "id": "x",\n  "entry": "i",\n  "assets": [\n    "a"\n  ]\n}\n', [])).toBe('{\n  "id": "x",\n  "entry": "i"\n}\n')
    expect(withAssets('{"assets":["a"],"entry":"i"}', [])).toBe('{"entry":"i"}')
    expect(JSON.parse(withAssets('{"assets":["a"]}', []))).toEqual({})
  })

  it('leaves a document with no assets and nothing to list as it is', () => {
    const text = '{\n  "entry": "i.html"\n}\n'
    expect(withAssets(text, [])).toBe(text)
  })

  it('is not fooled by braces, brackets, quotes and keys inside strings and nested values', () => {
    const text = '{"note": "a } ] \\" , \\"assets\\": [", "nested": {"assets": [1, {"entry": "no"}]}, "entry": "i", "n": 1.5e3, "t": true}'
    const out = withAssets(text, ['a.js'])
    expect(JSON.parse(out)).toEqual({ ...JSON.parse(text) as object, assets: ['a.js'] })
    expect(out.indexOf('"assets": ["a.js"]')).toBeGreaterThan(out.indexOf('"entry": "i"'))
  })

  it('works on the last assets member when a document repeats the key, the one JSON.parse reads', () => {
    const out = withAssets('{"assets":["one"],"entry":"i","assets":["two"]}', ['a.js'])
    expect(JSON.parse(out)).toEqual({ entry: 'i', assets: ['a.js'] })
  })
})
