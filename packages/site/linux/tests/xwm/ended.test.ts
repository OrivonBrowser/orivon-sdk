// The window manager's console once Xwayland has ended: one line, not one for every task that waited.
import { describe, expect, it } from 'vitest'
import { WindowManager } from '../../src/display/xwm/manager.js'

describe('an X connection that closed', () => {
  it('is said once', () => {
    const lines: string[] = []
    const manager = new WindowManager({ send: () => {}, close: () => {} }, { report: (line: string) => { lines.push(line) } } as unknown as ConstructorParameters<typeof WindowManager>[1])
    manager.end()
    for (let i = 0; i < 16; i++) manager['failed'](new Error('the X connection is closed'))
    expect(lines).toHaveLength(1)
  })
})
