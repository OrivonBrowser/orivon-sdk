// What a run reads of its processes is read from /proc, which other systems have not.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { memory, processorTime } from './run/lib/processes.mjs'

afterEach(() => { vi.restoreAllMocks() })

describe('the processes of a run off Linux', () => {
  it('says nothing instead of failing', () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    expect(memory()).toBeNull()
    expect(processorTime()).toBeNull()
  })
})
