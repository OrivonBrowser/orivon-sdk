import { describe, expect, it } from 'vitest'
import { withModuleHashes } from '../src/bundle/hashes-text.ts'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)

describe('withModuleHashes', () => {
  it('replaces a hash where it stands and touches no other byte, naming the entry', () => {
    const text = `{\n  "id": "x",\n  "integrations": [\n    { "type": "standard",  "module": "m.json", "hash":"${B}", "id": "s" },\n    { "type": "crypto", "id": "c" }\n  ],\n  "hash": "${B}"\n}\n`
    const done = withModuleHashes(text, [{ index: 0, key: 'module', hash: A }])
    expect(done.text).toBe(text.replace(`"hash":"${B}"`, `"hash":"${A}"`))
    expect(done.changed).toEqual([0])
  })

  it('adds a missing hash right after the member that names the file, in the layout of the entry', () => {
    const lines = '{\n  "integrations": [\n    {\n      "type": "standard",\n      "module": "m.json",\n      "id": "s"\n    }\n  ]\n}\n'
    expect(withModuleHashes(lines, [{ index: 0, key: 'module', hash: A }]).text).toBe(lines.replace('"module": "m.json",', `"module": "m.json",\n      "hash": "${A}",`))
    const inline = '{"integrations":[{"type":"extension","crx":"x.crx","id":"e"}]}'
    expect(withModuleHashes(inline, [{ index: 0, key: 'crx', hash: A }]).text).toBe(`{"integrations":[{"type":"extension","crx":"x.crx","hash":"${A}","id":"e"}]}`)
  })

  it('returns the text itself and no change when every hash is what is wanted', () => {
    const text = `{ "integrations": [ { "module": "m.json", "hash": "${A}" } ] }`
    expect(withModuleHashes(text, [{ index: 0, key: 'module', hash: A }])).toEqual({ text, changed: [] })
  })

  it('sets several entries at once, whatever the order they are given in', () => {
    const text = `{"integrations":[{"module":"a","hash":"${B}"},{"type":"x"},{"module":"c"}]}`
    const done = withModuleHashes(text, [{ index: 2, key: 'module', hash: A }, { index: 0, key: 'module', hash: A }])
    expect(JSON.parse(done.text)).toEqual({ integrations: [{ module: 'a', hash: A }, { type: 'x' }, { module: 'c', hash: A }] })
    expect(done.changed).toEqual([0, 2])
  })

  it('is not fooled by a hash or integrations inside a string or a nested value, and writes the last of a repeated key', () => {
    const text = `{"note":"\\"integrations\\": [ ]","integrations":[{"meta":{"hash":"${B}"},"module":"m","hash":"${B}","hash":"${B}"}]}`
    const done = withModuleHashes(text, [{ index: 0, key: 'module', hash: A }])
    expect(done.text).toBe(text.replace(`"hash":"${B}"}]}`, `"hash":"${A}"}]}`))
  })

  it('leaves a manifest with no integrations list, an entry that is no object and an index past the list as they are', () => {
    expect(withModuleHashes('{"id":"x"}', [{ index: 0, key: 'module', hash: A }])).toEqual({ text: '{"id":"x"}', changed: [] })
    expect(withModuleHashes('{"integrations":{"a":1}}', [{ index: 0, key: 'module', hash: A }]).changed).toEqual([])
    expect(withModuleHashes('{"integrations":["x"]}', [{ index: 0, key: 'module', hash: A }]).changed).toEqual([])
    expect(withModuleHashes('{"integrations":[{"module":"m"}]}', [{ index: 3, key: 'module', hash: A }]).changed).toEqual([])
  })
})
