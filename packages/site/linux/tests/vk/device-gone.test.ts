import { expect, it } from 'vitest'
import { deviceGone } from '../../src/display/vk/queue.js'

it('a program that ends while the card still works is not told of a failure', () => {
  // What Chromium says of a buffer whose device is destroyed while it is being mapped (vkgears closed by Escape).
  expect(deviceGone(new Error('AbortError: Failed to execute \'mapAsync\' on \'GPUBuffer\': Buffer was unmapped before mapping was resolved.'))).toBe(true)
  expect(deviceGone(new Error('OperationError: [Buffer] validation failed'))).toBe(false)
})
