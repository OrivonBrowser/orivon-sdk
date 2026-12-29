// The runner presses Orivon's own shortcuts, which differ on a Mac.
import { describe, expect, it } from 'vitest'
import { shortcut } from './orivon/lib/browser.mjs'

describe('a shortcut of the browser', () => {
  it('takes Cmd on a Mac, and Ctrl elsewhere', () => {
    expect(shortcut('T', ['control'], 'darwin')).toEqual(['meta'])
    expect(shortcut('T', ['control'], 'win32')).toEqual(['control'])
  })

  it('keeps Ctrl+Tab on a Mac', () => {
    expect(shortcut('Tab', ['control', 'shift'], 'darwin')).toEqual(['control', 'shift'])
  })
})
