import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { createPrompter } from '../src/prompt.ts'

function streams (): { input: PassThrough, output: PassThrough, written: () => string } {
  const input = new PassThrough()
  const output = new PassThrough()
  const chunks: string[] = []
  output.on('data', (chunk: Buffer) => chunks.push(chunk.toString('utf8')))
  return { input, output, written: () => chunks.join('') }
}

describe('createPrompter', () => {
  it('writes the question and gives back the line that answers it, one question at a time', async () => {
    const { input, output, written } = streams()
    const prompter = createPrompter(input, output)
    const first = prompter.ask('Name [x]: ')
    input.write('Acme\n')
    expect(await first).toBe('Acme')
    const second = prompter.ask('Next: ')
    input.write('\n')
    expect(await second).toBe('')
    expect(written()).toContain('Name [x]: ')
    expect(written()).toContain('Next: ')
    prompter.close()
  })

  it('gives back undefined once the input has ended, for the question waiting and for any later one', async () => {
    const { input, output } = streams()
    const prompter = createPrompter(input, output)
    const waiting = prompter.ask('Name: ')
    input.end()
    expect(await waiting).toBeUndefined()
    expect(await prompter.ask('Again: ')).toBeUndefined()
    prompter.close()
  })

  it('can be closed twice', () => {
    const { input, output } = streams()
    const prompter = createPrompter(input, output)
    prompter.close()
    expect(() => prompter.close()).not.toThrow()
  })
})

const later = (ms = 30): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

describe('createPrompter with several lines at once', () => {
  it('gives each line of one write to the next question, however late the question comes', async () => {
    const { input, output, written } = streams()
    const prompter = createPrompter(input, output)
    input.write('one\ntwo\nthree\n')
    await later()
    expect(await prompter.ask('A: ')).toBe('one')
    expect(await prompter.ask('B: ')).toBe('two')
    expect(await prompter.ask('C: ')).toBe('three')
    expect(written()).toBe('A: one\nB: two\nC: three\n')
    prompter.close()
  })

  it('does not wait for a line it already received, when the first question was asked before the write', async () => {
    const { input, output } = streams()
    const prompter = createPrompter(input, output)
    const first = prompter.ask('A: ')
    input.write('one\ntwo\nthree\n')
    expect(await first).toBe('one')
    expect(await prompter.ask('B: ')).toBe('two')
    expect(await prompter.ask('C: ')).toBe('three')
    prompter.close()
  })

  it('keeps the lines that came before the input ended, the last one with no newline too, then says the input ended and writes no question', async () => {
    const { input, output, written } = streams()
    const prompter = createPrompter(input, output)
    input.write('one\ntwo')
    input.end()
    await later()
    expect(await prompter.ask('A: ')).toBe('one')
    expect(await prompter.ask('B: ')).toBe('two')
    expect(await prompter.ask('C: ')).toBeUndefined()
    expect(written()).toBe('A: one\nB: two\n')
    prompter.close()
  })

  it('writes the question with its answer when the input is a pipe, so a log reads like a session', async () => {
    const { input, output, written } = streams()
    const prompter = createPrompter(input, output)
    const waiting = prompter.ask('Name [x]: ')
    await later()
    expect(written()).toBe('')
    input.write('Acme\n')
    expect(await waiting).toBe('Acme')
    expect(written()).toBe('Name [x]: Acme\n')
    prompter.close()
  })

  it('writes nothing for a question the input ended before', async () => {
    const { input, output, written } = streams()
    const prompter = createPrompter(input, output)
    const waiting = prompter.ask('Name: ')
    input.end()
    expect(await waiting).toBeUndefined()
    expect(written()).toBe('')
    prompter.close()
  })
})

describe('createPrompter at a terminal', () => {
  function terminal (): { input: PassThrough, output: PassThrough, written: () => string } {
    const input = Object.assign(new PassThrough(), { isTTY: true })
    const output = Object.assign(new PassThrough(), { isTTY: true, columns: 80 })
    const chunks: string[] = []
    output.on('data', (chunk: Buffer) => chunks.push(chunk.toString('utf8')))
    return { input, output, written: () => chunks.join('') }
  }

  it('shows the question and takes the line typed in answer to it', async () => {
    const { input, output, written } = terminal()
    const prompter = createPrompter(input, output)
    const waiting = prompter.ask('Name [x]: ')
    await later()
    expect(written()).toContain('Name [x]: ')
    input.write('Acme\r')
    expect(await waiting).toBe('Acme')
    prompter.close()
  })

  it('takes each of several lines pasted in one write for the next question, and shows each beside its question', async () => {
    const { input, output, written } = terminal()
    const prompter = createPrompter(input, output)
    const first = prompter.ask('A: ')
    input.write('one\rtwo\rthree\r')
    expect(await first).toBe('one')
    expect(await prompter.ask('B: ')).toBe('two')
    expect(await prompter.ask('C: ')).toBe('three')
    expect(written()).toContain('B: two\n')
    expect(written()).toContain('C: three\n')
    prompter.close()
  })
})

describe('a pipe that stays open and says nothing', () => {
  it('is shown its question after a while, so that the command is not silent', async () => {
    vi.useFakeTimers()
    const { input, output, written } = streams()
    const prompter = createPrompter(input, output)
    const answer = prompter.ask('Name: ')
    expect(written()).toBe('')
    await vi.advanceTimersByTimeAsync(3000)
    expect(written()).toContain('Name: (waiting for an answer on standard input')
    vi.useRealTimers()
    input.write('Acme\n')
    expect(await answer).toBe('Acme')
    expect(written().split('Name: ').length).toBe(2)
    prompter.close()
  })
})
