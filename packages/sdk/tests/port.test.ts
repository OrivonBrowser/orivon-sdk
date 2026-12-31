// Two commands of one test must not be told the same port.
import { describe, expect, it, vi } from 'vitest'
import { freePort } from './port.ts'

const picks = [5000, 5000, 5000, 5001]

vi.mock('node:net', () => ({
  createServer: () => {
    const port = picks.shift() as number
    return { on: () => undefined, listen: (_port: number, _host: string, ready: () => void) => { ready() }, address: () => ({ port }), close: (closed: () => void) => { closed() } }
  }
}))

describe('freePort', () => {
  it('does not hand out a port twice, though the system picks it again', async () => {
    expect([await freePort(), await freePort()]).toEqual([5000, 5001])
  })
})
