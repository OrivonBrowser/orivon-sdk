import { expect, test } from 'vitest'
import { putChanged } from '../../src/display/vk/queue.ts'

test('only the bytes the card changed are put back, in a word it wrote part of too', () => {
  const was = new Uint8Array(14).fill(2)
  const now = was.slice()
  now.fill(1, 1, 11)
  // The program has written the rest of its memory while the submit ran.
  const into = new Uint8Array(14).fill(3)
  putChanged(into, now, was)
  expect([...into]).toEqual([3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3])
})
