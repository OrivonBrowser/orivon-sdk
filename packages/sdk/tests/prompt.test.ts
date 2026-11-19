import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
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
