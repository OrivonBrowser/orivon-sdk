import { describe, expect, it } from 'vitest'
import { parseArgs } from '../src/args.ts'
import type { CommandSpec } from '../src/args.ts'
import * as words from '../src/words.ts'

const SPEC: CommandSpec = { values: ['target', 'config'], switches: ['score-hints'] }

describe('parseArgs', () => {
  it('reads an option with a value, as two words or with an equals sign, and a switch', () => {
    const result = parseArgs('check', ['--target', 'v0.1.0', '--config=a/b.json', '--score-hints'], SPEC)
    expect(result).toEqual({ ok: true, parsed: { values: { target: 'v0.1.0', config: 'a/b.json' }, switches: new Set(['score-hints']) } })
  })

  it('reads no options as none', () => {
    expect(parseArgs('check', [], SPEC)).toEqual({ ok: true, parsed: { values: {}, switches: new Set() } })
  })

  it('names an option the command does not have, a value that is missing and a switch given a value', () => {
    expect(parseArgs('check', ['--nope'], SPEC)).toEqual({ ok: false, message: words.unknownOption('check', '--nope') })
    expect(parseArgs('check', ['--target'], SPEC)).toEqual({ ok: false, message: words.optionNeedsValue('--target') })
    expect(parseArgs('check', ['--target', '--score-hints'], SPEC)).toEqual({ ok: false, message: words.optionNeedsValue('--target') })
    expect(parseArgs('check', ['--score-hints=yes'], SPEC)).toEqual({ ok: false, message: words.optionTakesNoValue('--score-hints') })
  })

  it('refuses an argument that is no option', () => {
    expect(parseArgs('doctor', ['now'], { values: [], switches: [] })).toEqual({ ok: false, message: words.unexpectedArgument('doctor', 'now') })
  })
})
