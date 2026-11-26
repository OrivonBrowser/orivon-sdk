import { describe, expect, it } from 'vitest'
import { parseArgs } from '../src/args.ts'
import type { CommandSpec } from '../src/args.ts'
import * as words from '../src/words.ts'

const SPEC: CommandSpec = { values: ['target', 'config'], switches: ['score-hints'] }

describe('parseArgs', () => {
  it('reads an option with a value, as two words or with an equals sign, and a switch', () => {
    const result = parseArgs('check', ['--target', 'v0.1.0', '--config=a/b.json', '--score-hints'], SPEC)
    expect(result).toEqual({ ok: true, parsed: { values: { target: 'v0.1.0', config: 'a/b.json' }, switches: new Set(['score-hints']), positional: [] } })
  })

  it('reads no options as none', () => {
    expect(parseArgs('check', [], SPEC)).toEqual({ ok: true, parsed: { values: {}, switches: new Set(), positional: [] } })
  })

  it('names an option the command does not have, a value that is missing and a switch given a value', () => {
    expect(parseArgs('check', ['--nope'], SPEC)).toEqual({ ok: false, message: words.unknownOption('check', '--nope') })
    expect(parseArgs('check', ['--target'], SPEC)).toEqual({ ok: false, message: words.optionNeedsValue('--target') })
    expect(parseArgs('check', ['--target', '--score-hints'], SPEC)).toEqual({ ok: false, message: words.optionNeedsValue('--target') })
    expect(parseArgs('check', ['--score-hints=yes'], SPEC)).toEqual({ ok: false, message: words.optionTakesNoValue('--score-hints') })
  })

  it('refuses an option given twice, a value or a switch, and names it', () => {
    expect(parseArgs('check', ['--target', 'a', '--target', 'b'], SPEC)).toEqual({ ok: false, message: words.optionRepeated('--target') })
    expect(parseArgs('check', ['--config=a.json', '--config', 'b.json'], SPEC)).toEqual({ ok: false, message: words.optionRepeated('--config') })
    expect(parseArgs('check', ['--score-hints', '--score-hints'], SPEC)).toEqual({ ok: false, message: words.optionRepeated('--score-hints') })
    expect(parseArgs('check', ['--nope', '--nope'], SPEC)).toEqual({ ok: false, message: words.unknownOption('check', '--nope') })
    expect(words.optionRepeated('--template')).toBe('--template is given more than once: give it one time')
  })

  it('refuses an argument that is no option', () => {
    expect(parseArgs('doctor', ['now'], { values: [], switches: [] })).toEqual({ ok: false, message: words.unexpectedArgument('doctor', 'now') })
  })

  it('reads the arguments a command names, among its options, and refuses one more or one fewer', () => {
    const spec: CommandSpec = { values: ['template'], switches: [], positional: ['dir'] }
    expect(parseArgs('init', ['my-names', '--template', 'name-resolution'], spec)).toEqual({ ok: true, parsed: { values: { template: 'name-resolution' }, switches: new Set(), positional: ['my-names'] } })
    expect(parseArgs('init', ['--template=a', 'my-names'], spec)).toMatchObject({ ok: true, parsed: { positional: ['my-names'] } })
    expect(parseArgs('init', ['--template', 'a'], spec)).toEqual({ ok: false, message: words.missingArgument('init', 'dir') })
    expect(parseArgs('init', ['a', 'b'], spec)).toEqual({ ok: false, message: words.unexpectedArgument('init', 'b') })
  })

  it('leaves out the arguments past `required`, and still takes them and refuses one more than the command names', () => {
    const spec: CommandSpec = { values: [], switches: [], positional: ['dir'], required: 0 }
    expect(parseArgs('init', [], spec)).toEqual({ ok: true, parsed: { values: {}, switches: new Set(), positional: [] } })
    expect(parseArgs('init', ['a'], spec)).toMatchObject({ ok: true, parsed: { positional: ['a'] } })
    expect(parseArgs('init', ['a', 'b'], spec)).toEqual({ ok: false, message: words.unexpectedArgument('init', 'b') })
    const two: CommandSpec = { values: [], switches: [], positional: ['from', 'to'], required: 1 }
    expect(parseArgs('copy', [], two)).toEqual({ ok: false, message: words.missingArgument('copy', 'from') })
    expect(parseArgs('copy', ['a'], two)).toMatchObject({ ok: true, parsed: { positional: ['a'] } })
  })

  it('reads any other option as one with a value when the command is open, and still refuses a switch given a value', () => {
    const spec: CommandSpec = { values: ['template'], switches: ['yes'], positional: ['dir'], open: true }
    expect(parseArgs('init', ['d', '--template', 't', '--scheme', 'demo', '--url=https://a.example/?q=%s', '--yes'], spec)).toEqual({
      ok: true,
      parsed: { values: { template: 't', scheme: 'demo', url: 'https://a.example/?q=%s' }, switches: new Set(['yes']), positional: ['d'] }
    })
    expect(parseArgs('init', ['d', '--scheme'], spec)).toEqual({ ok: false, message: words.optionNeedsValue('--scheme') })
    expect(parseArgs('init', ['d', '--yes=1'], spec)).toEqual({ ok: false, message: words.optionTakesNoValue('--yes') })
    expect(Object.keys((parseArgs('init', ['d', '--__proto__', 'x'], spec) as { parsed: { values: object } }).parsed.values)).toEqual(['__proto__'])
    expect(parseArgs('check', ['--scheme', 'demo'], SPEC)).toEqual({ ok: false, message: words.unknownOption('check', '--scheme') })
    expect(parseArgs('init', ['d', '--scheme', 'demo', '--scheme', 'other'], spec)).toEqual({ ok: false, message: words.optionRepeated('--scheme') })
  })
})
